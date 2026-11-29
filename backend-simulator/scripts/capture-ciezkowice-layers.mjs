// Explicit, owner-authorized (2026-11-29) one-off capture of public GUGiK evidence for the
// Ciężkowice simulator area, in the form ACQUIRE-001 expects the backend to produce: one bounded
// EPSG:2180 GetMap image per layer at a declared resolution. Never run by build, test or hot reload.
// Existing responses are reused, so re-running only derives files and never repeats requests.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { deflateSync } from 'node:zlib';
import proj4 from '../../frontend/node_modules/proj4/dist/proj4-src.js';

const root = fileURLToPath(new URL('../../', import.meta.url));
const destination = join(root, 'backend-simulator/fixtures/ciezkowice-capture');
const manifestPath = join(destination, 'capture.json');
mkdirSync(destination, { recursive: true });
const previous = existsSync(manifestPath)
  ? JSON.parse(readFileSync(manifestPath, 'utf8'))
  : { responses: [] };
const BUDGET = 16 * 1024 * 1024;
const MAX_RESPONSE = 8 * 1024 * 1024;
let consumed = 0;
const responses = [];

// 512 × 512 m product extent centred on the archived parcel crop (EPSG:2180, easting/northing).
const CENTER = [642656.5, 213787.75];
const EXTENT = [CENTER[0] - 256, CENTER[1] - 256, CENTER[0] + 256, CENTER[1] + 256];

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const sha256 = (bytes) => createHash('sha256').update(bytes).digest('hex');
const isPng = (bytes) => bytes.length > 24 && bytes.toString('hex', 0, 8) === '89504e470d0a1a0a';

async function fetchPng(name, base, params) {
  const url = `${base}?${new URLSearchParams(params)}`;
  const file = `${name}.png`;
  const cached = previous.responses.find((entry) => entry.name === name && entry.url === url);
  if (cached && existsSync(join(destination, file))) {
    const bytes = readFileSync(join(destination, file));
    if (sha256(bytes) !== cached.sha256) throw new Error(`Cached response changed: ${name}`);
    consumed += bytes.length;
    responses.push(cached);
    return bytes;
  }
  await sleep(400);
  const fetchedAt = new Date().toISOString().replace(/\.\d+Z$/, 'Z');
  const response = await fetch(url, { signal: AbortSignal.timeout(45_000) });
  const bytes = Buffer.from(await response.arrayBuffer());
  consumed += bytes.length;
  if (bytes.length > MAX_RESPONSE || consumed > BUDGET)
    throw new Error('Capture exceeded the explicit byte budget');
  const contentType = response.headers.get('content-type');
  if (!response.ok || !contentType?.startsWith('image/png') || !isPng(bytes)) {
    responses.push({
      name,
      url,
      fetchedAt,
      status: response.status,
      contentType,
      error: bytes.toString('utf8', 0, 400),
    });
    console.error(
      `FAILED ${name}: ${response.status} ${contentType} ${bytes.toString('utf8', 0, 200)}`,
    );
    return null;
  }
  writeFileSync(join(destination, file), bytes);
  const record = {
    name,
    url,
    fetchedAt,
    status: response.status,
    contentType,
    file,
    bytes: bytes.length,
    sha256: sha256(bytes),
    width: bytes.readUInt32BE(16),
    height: bytes.readUInt32BE(20),
  };
  responses.push(record);
  return bytes;
}

/** WMS 1.3.0 with EPSG:2180 uses northing,easting axis order in BBOX. */
function getMap(layers, resolution, { version = '1.3.0' } = {}) {
  const size = String(Math.round((EXTENT[2] - EXTENT[0]) / resolution));
  const bbox =
    version === '1.3.0'
      ? [EXTENT[1], EXTENT[0], EXTENT[3], EXTENT[2]]
      : [EXTENT[0], EXTENT[1], EXTENT[2], EXTENT[3]];
  return {
    SERVICE: 'WMS',
    VERSION: version,
    REQUEST: 'GetMap',
    LAYERS: layers,
    STYLES: '',
    [version === '1.3.0' ? 'CRS' : 'SRS']: 'EPSG:2180',
    BBOX: bbox.join(','),
    WIDTH: size,
    HEIGHT: size,
    FORMAT: 'image/png',
    TRANSPARENT: 'TRUE',
  };
}

const ORTO = 'https://mapy.geoportal.gov.pl/wss/service/PZGIK/ORTO/WMS/StandardResolution';
const KIEG = 'https://integracja.gugik.gov.pl/cgi-bin/KrajowaIntegracjaEwidencjiGruntow';
const KIUT = 'https://integracja.gugik.gov.pl/cgi-bin/KrajowaIntegracjaUzbrojeniaTerenu';
const KINA = 'https://mapy.geoportal.gov.pl/wss/ext/KrajowaIntegracjaNumeracjiAdresowej';
const WMTS = 'https://mapy.geoportal.gov.pl/wss/service/WMTS/guest/wmts/BDOT10k-BDOO';

const LAYERS = [
  {
    id: 'ortho',
    service: ORTO,
    layers: 'Raster',
    resolution: 0.5,
    provider: 'GUGIK_ORTO_WMS',
    dataset: 'GUGiK ORTO StandardResolution · Raster',
  },
  {
    id: 'egib',
    service: KIEG,
    layers: 'budynki,numery_dzialek',
    resolution: 0.25,
    provider: 'GUGIK_KIEG_WMS',
    dataset: 'KIEG · budynki, numery_dzialek',
  },
  {
    id: 'land-classes',
    service: KIEG,
    layers: 'uzytki,kontury',
    resolution: 0.25,
    provider: 'GUGIK_KIEG_WMS',
    dataset: 'KIEG · uzytki, kontury',
  },
  {
    id: 'addresses',
    service: KINA,
    layers: 'A08_Ulice,A07_Punkty_adresowe',
    resolution: 0.25,
    provider: 'GUGIK_KINA_WMS',
    dataset: 'KINA · A08_Ulice, A07_Punkty_adresowe',
  },
  {
    id: 'power',
    service: KIUT,
    layers: 'przewod_elektroenergetyczny',
    resolution: 0.25,
    provider: 'GUGIK_KIUT_WMS',
    dataset: 'KIUT · przewod_elektroenergetyczny',
  },
  {
    id: 'water',
    service: KIUT,
    layers: 'przewod_wodociagowy',
    resolution: 0.25,
    provider: 'GUGIK_KIUT_WMS',
    dataset: 'KIUT · przewod_wodociagowy',
  },
  {
    id: 'sewer',
    service: KIUT,
    layers: 'przewod_kanalizacyjny',
    resolution: 0.25,
    provider: 'GUGIK_KIUT_WMS',
    dataset: 'KIUT · przewod_kanalizacyjny',
  },
];

const layers = [];
for (const layer of LAYERS) {
  const bytes = await fetchPng(
    `layer-${layer.id}`,
    layer.service,
    getMap(layer.layers, layer.resolution),
  );
  const record = responses.at(-1);
  layers.push(
    bytes
      ? {
          id: layer.id,
          file: record.file,
          sha256: record.sha256,
          width: record.width,
          height: record.height,
          resolution: layer.resolution,
          provider: layer.provider,
          dataset: layer.dataset,
          acquiredAt: record.fetchedAt,
          url: record.url,
        }
      : {
          id: layer.id,
          failed: true,
          provider: layer.provider,
          dataset: layer.dataset,
          acquiredAt: record.fetchedAt,
          url: record.url,
        },
  );
}

// BDOT10k/BDOO base map: 4 × 4 WMTS tiles of matrix 11 (0.529 m/px) around the extent.
const MATRIX = 'EPSG:2180:11';
const SCALE_DENOMINATOR = 1889.8847321428573; // from GetCapabilities; resolution = sd × 0.00028
const BASE_RESOLUTION = SCALE_DENOMINATOR * 0.00028;
const TILE = 512;
const ORIGIN = [100000, 850000]; // TopLeftCorner "850000.0 100000.0" in urn EPSG::2180 (N, E) order
const span = TILE * BASE_RESOLUTION;
const col0 = Math.floor((CENTER[0] - 2 * span - ORIGIN[0]) / span) + 1;
const row0 = Math.floor((ORIGIN[1] - (CENTER[1] + 2 * span)) / span) + 1;
const baseTiles = [];
for (let row = row0; row < row0 + 4; row++)
  for (let col = col0; col < col0 + 4; col++) {
    const bytes = await fetchPng(`base-${row}-${col}`, WMTS, {
      SERVICE: 'WMTS',
      REQUEST: 'GetTile',
      VERSION: '1.0.0',
      LAYER: 'BDOT10k',
      STYLE: 'default',
      FORMAT: 'image/png',
      TILEMATRIXSET: 'EPSG:2180',
      TILEMATRIX: MATRIX,
      TILEROW: String(row),
      TILECOL: String(col),
    });
    const record = responses.at(-1);
    if (bytes)
      baseTiles.push({
        row,
        col,
        file: record.file,
        sha256: record.sha256,
        acquiredAt: record.fetchedAt,
      });
  }

// Plan zones and OUZ come from the configured APP document (the legacy retained published GML),
// rendered onto the same 0.25 m grid as the captured label layers.
const config = JSON.parse(readFileSync(join(root, 'mapa/project-config.json'), 'utf8'));
const gmlBytes = readFileSync(join(root, 'mapa/sources', config.plan.file));
const forward = proj4(
  '+proj=tmerc +lat_0=0 +lon_0=21 +k=0.999923 +x_0=7500000 +y_0=0 +ellps=GRS80 +units=m +no_defs',
  '+proj=tmerc +lat_0=0 +lon_0=19 +k=0.9993 +x_0=500000 +y_0=-5300000 +ellps=GRS80 +units=m +no_defs',
);
const planResolution = 0.25;
const width = Math.round((EXTENT[2] - EXTENT[0]) / planResolution);
const height = width;

function planFeatures(gml, tag) {
  const features = [];
  for (const match of gml.matchAll(new RegExp(`<app:${tag}\\b[\\s\\S]*?</app:${tag}>`, 'g'))) {
    const node = match[0];
    const rings = [...node.matchAll(/<gml:posList[^>]*>([^<]+)<\/gml:posList>/g)].map((list) => {
      const values = list[1].trim().split(/\s+/).map(Number);
      const ring = [];
      for (let i = 0; i + 1 < values.length; i += 2) {
        const [e, n] = forward.forward([values[i + 1], values[i]]);
        ring.push([(e - EXTENT[0]) / planResolution, (EXTENT[3] - n) / planResolution]);
      }
      return ring;
    });
    const points = rings.flat();
    const xs = points.map((p) => p[0]),
      ys = points.map((p) => p[1]);
    if (
      !points.length ||
      Math.max(...xs) < 0 ||
      Math.min(...xs) > width ||
      Math.max(...ys) < 0 ||
      Math.min(...ys) > height
    )
      continue;
    features.push({
      designation: /<app:oznaczenie>([^<]*)</.exec(node)?.[1] ?? '',
      symbol: /<app:symbol>([^<]*)</.exec(node)?.[1] ?? '',
      rings,
    });
  }
  return features;
}
function blend(pixels, x, y, [r, g, b], alpha) {
  if (x < 0 || y < 0 || x >= width || y >= height) return;
  const i = (y * width + x) * 4,
    a0 = pixels[i + 3] / 255,
    a = alpha + a0 * (1 - alpha);
  for (const [c, value] of [r, g, b].entries())
    pixels[i + c] = Math.round((value * alpha + pixels[i + c] * a0 * (1 - alpha)) / a);
  pixels[i + 3] = Math.round(a * 255);
}
function fill(pixels, rings, color, alpha) {
  for (let y = 0; y < height; y++) {
    const cy = y + 0.5,
      xs = [];
    for (const ring of rings)
      for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
        const [xa, ya] = ring[j],
          [xb, yb] = ring[i];
        if (ya > cy !== yb > cy) xs.push(xa + ((cy - ya) / (yb - ya)) * (xb - xa));
      }
    xs.sort((a, b) => a - b);
    for (let k = 0; k + 1 < xs.length; k += 2)
      for (let x = Math.max(0, Math.ceil(xs[k] - 0.5)); x < Math.min(width, xs[k + 1] - 0.5); x++)
        blend(pixels, x, y, color, alpha);
  }
}
function stroke(pixels, rings, color, alpha, halfWidth, dash) {
  const painted = new Set();
  for (const ring of rings) {
    let along = 0;
    for (let i = 1; i < ring.length; i++) {
      const [xa, ya] = ring[i - 1],
        [xb, yb] = ring[i],
        length = Math.hypot(xb - xa, yb - ya),
        steps = Math.max(1, Math.ceil(length * 2));
      for (let s = 0; s <= steps; s++) {
        const t = s / steps;
        if (dash && ((along + t * length) * planResolution) % (dash[0] + dash[1]) > dash[0])
          continue;
        const cx = xa + t * (xb - xa),
          cy = ya + t * (yb - ya);
        for (let oy = -halfWidth; oy <= halfWidth; oy++)
          for (let ox = -halfWidth; ox <= halfWidth; ox++) {
            const x = Math.floor(cx + ox),
              y = Math.floor(cy + oy),
              key = y * width + x;
            if (painted.has(key)) continue;
            painted.add(key);
            blend(pixels, x, y, color, alpha);
          }
      }
      along += length;
    }
  }
}
const ZONE_COLORS = { SO: [95, 143, 104], SJ: [212, 167, 44], SC: [154, 68, 85] };
const gml = gmlBytes.toString('utf8');
const derived = [];
for (const [id, tag] of [
  ['planning-zones', 'StrefaPlanistyczna'],
  ['ouz', 'ObszarUzupelnieniaZabudowy'],
]) {
  const pixels = Buffer.alloc(width * height * 4);
  const features = planFeatures(gml, tag);
  for (const f of features)
    id === 'ouz'
      ? fill(pixels, f.rings, [82, 105, 165], 0.14)
      : fill(pixels, f.rings, ZONE_COLORS[f.symbol] ?? ZONE_COLORS.SJ, 0.26);
  for (const f of features)
    id === 'ouz'
      ? stroke(pixels, f.rings, [82, 105, 165], 1, 1, [5, 3])
      : stroke(
          pixels,
          f.rings,
          (ZONE_COLORS[f.symbol] ?? ZONE_COLORS.SJ).map((v) => v * 0.6),
          0.9,
          1,
        );
  const packed = deflateSync(pixels, { level: 9 });
  const file = `plan-${id}.rgba.deflate`;
  writeFileSync(join(destination, file), packed);
  derived.push({
    id,
    file,
    encoding: 'deflate-rgba8',
    sha256: sha256(packed),
    width,
    height,
    resolution: planResolution,
    provider: 'APP_PLAN_GML',
    dataset: `APP · ${tag} (${features.map((f) => f.designation).join(', ')})`,
    sourceDataDate: config.plan.date,
    source: `mapa/sources/${config.plan.file}`,
    sourceSha256: sha256(gmlBytes),
    sourceUrl: config.plan.url,
  });
}

// Keep earlier failed attempts as history; they were real requests.
for (const entry of previous.responses)
  if (entry.error && !responses.some((r) => r.name === entry.name && r.url === entry.url))
    responses.unshift(entry);

writeFileSync(
  manifestPath,
  JSON.stringify(
    {
      schemaVersion: 1,
      label: 'Ciężkowice — one-off captured GUGiK evidence (owner-authorized 2026-11-29)',
      crs: 'EPSG:2180',
      axisOrder: 'easting-northing',
      extent: EXTENT,
      layers,
      plan: derived,
      base: {
        service: WMTS,
        layer: 'BDOT10k',
        matrix: MATRIX,
        resolution: BASE_RESOLUTION,
        tileSize: TILE,
        origin: ORIGIN,
        tiles: baseTiles,
      },
      responses,
      limitations: [
        'One bounded 512 x 512 m capture; not refreshed, not national coverage.',
        'WMS renderings are indicative; GetMap does not report source data dates.',
        'Plan zones and OUZ are rendered from the published GML; designations are listed, not drawn.',
      ],
    },
    null,
    2,
  ) + '\n',
);
console.log(
  JSON.stringify({
    consumed,
    layers: layers.map((l) => [l.id, l.failed ? 'FAILED' : `${l.width}x${l.height}`]),
    baseTiles: baseTiles.length,
  }),
);
