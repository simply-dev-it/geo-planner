import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { inflateSync } from 'node:zlib';

import { decodeRgbaPng } from './png.js';

type Bounds = readonly [number, number, number, number];

interface CapturedLayer {
  id: string;
  file?: string;
  sha256?: string;
  width?: number;
  height?: number;
  resolution?: number;
  provider: string;
  dataset: string;
  acquiredAt: string;
  url: string;
  failed?: boolean;
}
interface DerivedPlanLayer {
  id: string;
  file: string;
  sha256: string;
  width: number;
  height: number;
  resolution: number;
  provider: string;
  dataset: string;
  sourceDataDate: string;
}
interface BaseTile {
  row: number;
  col: number;
  file: string;
  sha256: string;
  acquiredAt: string;
}
interface CaptureManifest {
  extent: Bounds;
  layers: CapturedLayer[];
  plan: DerivedPlanLayer[];
  base: {
    resolution: number;
    tileSize: number;
    origin: [number, number];
    tiles: BaseTile[];
  };
}

const FIXTURES = new URL('../fixtures/ciezkowice-capture/', import.meta.url);
/** One-off owner-authorized GUGiK capture for the Ciężkowice simulator area. */
export const CAPTURE = JSON.parse(
  readFileSync(new URL('capture.json', FIXTURES), 'utf8'),
) as CaptureManifest;
export const CAPTURE_EXTENT = CAPTURE.extent;

/** What the simulator knows about one captured or derived project layer. */
export interface CapturedLayerInfo {
  readonly id: string;
  readonly provider: string;
  readonly dataset: string;
  readonly resolution: number;
  readonly sourceDataDate: string | null;
  readonly acquiredAt: string | null;
  readonly attribution: string;
}

const ATTRIBUTION: Record<string, string> = {
  GUGIK_ORTO_WMS: 'GUGiK ORTO WMS',
  GUGIK_KIEG_WMS: 'GUGiK KIEG WMS',
  GUGIK_KIUT_WMS: 'GUGiK KIUT WMS',
  GUGIK_KINA_WMS: 'GUGiK KINA WMS',
};

export function capturedLayer(id: string): CapturedLayerInfo | undefined {
  const captured = CAPTURE.layers.find((layer) => layer.id === id && !layer.failed);
  if (captured)
    return {
      id,
      provider: captured.provider,
      dataset: captured.dataset,
      resolution: captured.resolution!,
      sourceDataDate: null,
      acquiredAt: captured.acquiredAt,
      attribution: `${ATTRIBUTION[captured.provider] ?? 'GUGiK WMS'}; one-off capture ${captured.acquiredAt.slice(0, 10)}; indicative only.`,
    };
  const plan = CAPTURE.plan.find((layer) => layer.id === id);
  if (plan)
    return {
      id,
      provider: plan.provider,
      dataset: plan.dataset,
      resolution: plan.resolution,
      sourceDataDate: plan.sourceDataDate,
      acquiredAt: null,
      attribution: 'Published general plan GML (APP); rendered for preview only.',
    };
  return undefined;
}

export interface Raster {
  readonly width: number;
  readonly height: number;
  readonly pixels: Buffer;
}

function verified(file: string, sha256: string): Buffer {
  const bytes = readFileSync(new URL(file, FIXTURES));
  if (createHash('sha256').update(bytes).digest('hex') !== sha256)
    throw new Error(`Captured fixture checksum mismatch: ${file}`);
  return bytes;
}

const rasters = new Map<string, Raster>();

/** Decoded RGBA raster of a captured layer covering CAPTURE_EXTENT, loaded lazily. */
export function capturedRaster(id: string): Raster | undefined {
  const cached = rasters.get(id);
  if (cached) return cached;
  let raster: Raster | undefined;
  const captured = CAPTURE.layers.find((layer) => layer.id === id && !layer.failed);
  if (captured) raster = decodeRgbaPng(verified(captured.file!, captured.sha256!));
  const plan = CAPTURE.plan.find((layer) => layer.id === id);
  if (plan) {
    const pixels = inflateSync(verified(plan.file, plan.sha256), {
      maxOutputLength: plan.width * plan.height * 4,
    });
    if (pixels.length !== plan.width * plan.height * 4)
      throw new Error(`Plan raster size mismatch: ${id}`);
    raster = { width: plan.width, height: plan.height, pixels };
  }
  if (raster) rasters.set(id, raster);
  return raster;
}

const baseTiles = new Map<string, Raster | null>();

/** BDOT10k base map pixel (RGBA) at a product coordinate, or undefined outside the capture. */
export function basePixel(e: number, n: number): Buffer | undefined {
  const base = CAPTURE.base;
  const span = base.tileSize * base.resolution;
  const fx = (e - base.origin[0]) / span;
  const fy = (base.origin[1] - n) / span;
  const col = Math.floor(fx);
  const row = Math.floor(fy);
  const key = `${row}/${col}`;
  let tile = baseTiles.get(key);
  if (tile === undefined) {
    const entry = base.tiles.find((t) => t.row === row && t.col === col);
    tile = entry ? decodeRgbaPng(verified(entry.file, entry.sha256)) : null;
    baseTiles.set(key, tile);
  }
  if (!tile) return undefined;
  const px = Math.min(base.tileSize - 1, Math.floor((fx - col) * base.tileSize));
  const py = Math.min(base.tileSize - 1, Math.floor((fy - row) * base.tileSize));
  const i = (py * base.tileSize + px) * 4;
  return tile.pixels.subarray(i, i + 4);
}

export const BASE_ATTRIBUTION = `GUGiK BDOT10k/BDOO WMTS; one-off capture ${
  CAPTURE.base.tiles[0]?.acquiredAt.slice(0, 10) ?? 'unknown'
}; indicative only.`;
