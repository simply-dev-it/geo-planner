import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { inflateSync } from 'node:zlib';

import { createInteractiveSimulatorState } from './interactive-scenarios.js';
import { routeRequest } from './server.js';
import { CAPTURE_EXTENT } from './capture-data.js';

const API = '/api/v1';
type State = ReturnType<typeof createInteractiveSimulatorState>;

function request(method: string, path: string, state: State, body?: unknown) {
  return routeRequest(
    method,
    path,
    'project-layers-test',
    body === undefined ? undefined : JSON.stringify(body),
    { 'idempotency-key': `layers-test-attempt-${state.nextProjectNumber}` },
    state,
  );
}

function createProject(state: State, bounds: readonly number[]): string {
  const workingExtent = { crs: 'EPSG:2180', axisOrder: 'easting-northing', bounds };
  const preview = request('POST', `${API}/projects/previews`, state, {
    parcelIds: [],
    workingExtent,
  });
  const created = request('POST', `${API}/projects`, state, {
    name: 'Layer fixture project',
    parcelIds: [],
    workingExtent,
    previewFingerprint: preview.body['previewFingerprint'],
  });
  assert.equal(created.status, 201);
  return String(created.body['id']);
}

type Layer = Record<string, unknown> & { provenance: Record<string, unknown> };

function layers(state: State, projectId: string): Layer[] {
  const response = request('GET', `${API}/projects/${projectId}/layers`, state);
  assert.equal(response.status, 200);
  assert.equal(response.body['projectId'], projectId);
  return response.body['layers'] as Layer[];
}

function pngAlpha(body: Buffer): number[] {
  // IHDR colour type 6 (RGBA) at byte 25; single IDAT chunk from byte 33.
  assert.equal(body[25], 6);
  const length = body.readUInt32BE(33);
  const pixels = inflateSync(body.subarray(41, 41 + length));
  const alpha: number[] = [];
  for (let row = 0; row < 256; row++)
    for (let col = 0; col < 256; col++) alpha.push(pixels[row * 1025 + 1 + col * 4 + 3]!);
  return alpha;
}

test('lists the fixed catalogue in render order with LAYER-001 defaults', () => {
  const state = createInteractiveSimulatorState();
  const id = createProject(state, [100000, 200000, 100100, 200100]);
  const result = layers(state, id);

  assert.deepEqual(
    result.map((layer) => layer['id']),
    [
      'ortho',
      'planning-zones',
      'ouz',
      'egib',
      'land-classes',
      'addresses',
      'power',
      'water',
      'sewer',
      'parcels',
    ],
  );
  const visible = result.filter((layer) => layer['visible']).map((layer) => layer['id']);
  assert.deepEqual(visible, ['ortho', 'planning-zones', 'egib', 'parcels']);
  for (const layer of result) {
    assert.equal(layer['visible'], layer['defaultVisible']);
    assert.equal(layer.provenance['crs'], 'EPSG:2180');
  }
});

test('fictional projects exercise every readiness state deterministically', () => {
  const state = createInteractiveSimulatorState();
  const id = createProject(state, [100000, 200000, 100100, 200100]);
  const readiness = Object.fromEntries(
    layers(state, id).map((layer) => [layer['id'], layer['readiness']]),
  );
  assert.deepEqual(readiness, {
    ortho: 'no_coverage',
    'planning-zones': 'failed',
    ouz: 'stale',
    egib: 'ready',
    'land-classes': 'no_coverage',
    addresses: 'pending',
    power: 'unavailable',
    water: 'unavailable',
    sewer: 'unavailable',
    parcels: 'ready',
  });
  const parcels = layers(state, id).find((layer) => layer['id'] === 'parcels')!;
  assert.ok((parcels['warnings'] as string[]).includes('Projekt nie ma wybranych działek.'));
});

const ALL_CAPTURED = [
  'ortho',
  'planning-zones',
  'ouz',
  'egib',
  'land-classes',
  'addresses',
  'power',
  'water',
  'sewer',
];

test('captured Ciężkowice extent serves real layers with honest provenance', () => {
  const state = createInteractiveSimulatorState();
  const [minE, minN] = CAPTURE_EXTENT;
  const id = createProject(state, [minE + 50, minN + 50, minE + 250, minN + 250]);
  const result = new Map(layers(state, id).map((layer) => [String(layer['id']), layer]));
  const get = (layerId: string): Layer => {
    const layer = result.get(layerId);
    assert.ok(layer, layerId);
    return layer;
  };
  for (const layerId of ALL_CAPTURED) {
    const layer = get(layerId);
    assert.equal(layer['readiness'], 'ready', layerId);
    assert.ok(typeof layer.provenance['resolution'] === 'number', layerId);
    // Attributions travel in HTTP headers, which must stay ASCII.
    assert.match(String(layer.provenance['attribution']), /^[\x20-\x7e]+$/);
  }
  assert.equal(get('ortho').provenance['resolution'], 0.5);
  assert.equal(get('egib').provenance['resolution'], 0.25);
  assert.equal(get('egib').provenance['provider'], 'GUGIK_KIEG_WMS');
  assert.equal(get('egib').provenance['sourceDataDate'], null);
  assert.match(String(get('egib').provenance['acquiredAt']), /^2026-11-29T/);
  assert.equal(get('planning-zones').provenance['sourceDataDate'], '2026-06-17');
  assert.equal(get('planning-zones').provenance['acquiredAt'], null);
  assert.match(String(get('planning-zones').provenance['dataset']), /39SO/);
  assert.equal(get('parcels').provenance['resolution'], null);
});

test('real sample areas outside the capture report no coverage', () => {
  const state = createInteractiveSimulatorState();
  const [, , maxE, maxN] = CAPTURE_EXTENT;
  const id = createProject(state, [maxE + 1000, maxN + 1000, maxE + 1200, maxN + 1200]);
  for (const layer of layers(state, id))
    assert.equal(
      layer['readiness'],
      layer['id'] === 'parcels' ? 'ready' : 'no_coverage',
      String(layer['id']),
    );
});

test('a project reaching beyond the capture is warned about partial coverage', () => {
  const state = createInteractiveSimulatorState();
  const [minE, minN] = CAPTURE_EXTENT;
  const id = createProject(state, [minE - 100, minN + 50, minE + 100, minN + 250]);
  const egib = layers(state, id).find((layer) => layer['id'] === 'egib')!;
  assert.equal(egib['readiness'], 'ready');
  assert.ok(
    (egib['warnings'] as string[]).includes('Dane pokrywają tylko część obszaru projektu.'),
  );
  assert.deepEqual(egib.provenance['extent'], [minE, minN + 50, minE + 100, minN + 250]);
});

test('persists visibility per project and validates the command', () => {
  const state = createInteractiveSimulatorState();
  const first = createProject(state, [100000, 200000, 100100, 200100]);
  const second = createProject(state, [100000, 200000, 100200, 200100]);

  const hidden = request('PUT', `${API}/projects/${first}/layers/ortho/visibility`, state, {
    visible: false,
  });
  const shown = request('PUT', `${API}/projects/${first}/layers/ouz/visibility`, state, {
    visible: true,
  });
  assert.equal(hidden.status, 200);
  assert.equal(hidden.body['id'], 'ortho');
  assert.equal(hidden.body['visible'], false);
  assert.equal(shown.body['visible'], true);

  const reopened = Object.fromEntries(layers(state, first).map((l) => [l['id'], l['visible']]));
  assert.equal(reopened['ortho'], false);
  assert.equal(reopened['ouz'], true);
  const other = Object.fromEntries(layers(state, second).map((l) => [l['id'], l['visible']]));
  assert.equal(other['ortho'], true);
  assert.equal(other['ouz'], false);

  const path = `${API}/projects/${first}/layers/ortho/visibility`;
  assert.equal(request('PUT', path, state, { visible: 'no' }).status, 400);
  assert.equal(request('PUT', path, state, { visible: true, extra: 1 }).status, 400);
  assert.equal(
    request('PUT', `${API}/projects/${first}/layers/unknown/visibility`, state, {
      visible: true,
    }).status,
    404,
  );
  assert.equal(request('GET', `${API}/projects/not-a-uuid/layers`, state).status, 400);
  assert.equal(
    request('GET', `${API}/projects/00000000-0000-4000-8000-999999999999/layers`, state).status,
    404,
  );
});

test('serves transparent tiles only for drawable raster layers', () => {
  const state = createInteractiveSimulatorState();
  const id = createProject(state, [100000, 200000, 100100, 200100]);
  // z=16 tile containing easting 100000 / northing 200000.
  const z = 16;
  const span = 3000000 / 2 ** z;
  const x = Math.floor((100000 + 1000000) / span);
  const y = Math.floor((2000000 - 200000) / span);
  const egib = request('GET', `${API}/projects/${id}/layers/egib/tiles/${z}/${x}/${y}`, state);
  assert.equal(egib.status, 200);
  assert.equal(egib.contentType, 'image/png');
  assert.equal(
    egib.headers?.['x-map-attribution'],
    'Synthetic fixture only; no external map source.',
  );
  const alpha = pngAlpha(egib.rawBody!);
  assert.ok(alpha.some((value) => value === 0));
  assert.ok(alpha.some((value) => value > 0));

  for (const layerId of ['planning-zones', 'addresses', 'power', 'parcels']) {
    const response = request(
      'GET',
      `${API}/projects/${id}/layers/${layerId}/tiles/${z}/${x}/${y}`,
      state,
    );
    assert.equal(response.status, 409, layerId);
    assert.equal(response.body['errorCode'], 'LAYER_NOT_DRAWABLE');
  }
  assert.equal(request('GET', `${API}/projects/${id}/layers/egib/tiles/0/1/0`, state).status, 400);
  const unknown = request('GET', `${API}/projects/${id}/layers/nope/tiles/0/0/0`, state);
  assert.equal(unknown.status, 404);
  assert.equal(unknown.body['errorCode'], 'NOT_FOUND');
});

function tileAt(z: number, e: number, n: number): [number, number] {
  const span = 3000000 / 2 ** z;
  return [Math.floor((e + 1000000) / span), Math.floor((2000000 - n) / span)];
}

test('captured ortho overlay is opaque inside the capture and transparent outside', () => {
  const state = createInteractiveSimulatorState();
  const [minE, minN] = CAPTURE_EXTENT;
  const id = createProject(state, [minE + 50, minN + 50, minE + 250, minN + 250]);
  const [ix, iy] = tileAt(18, minE + 100, minN + 100);
  const [ox, oy] = tileAt(18, minE - 5000, minN);
  const inside = request('GET', `${API}/projects/${id}/layers/ortho/tiles/18/${ix}/${iy}`, state);
  const outside = request('GET', `${API}/projects/${id}/layers/ortho/tiles/18/${ox}/${oy}`, state);
  assert.equal(inside.status, 200);
  assert.equal(inside.headers?.['x-simulator-fixture'], 'captured-ciezkowice-layer-256px-png');
  assert.ok(pngAlpha(inside.rawBody!).every((value) => value === 255));
  assert.ok(pngAlpha(outside.rawBody!).every((value) => value === 0));
});

test('captured zone overlay keeps partial transparency so the orthophoto shows through', () => {
  const state = createInteractiveSimulatorState();
  const [minE, minN] = CAPTURE_EXTENT;
  const id = createProject(state, [minE + 50, minN + 50, minE + 250, minN + 250]);
  const [x, y] = tileAt(17, minE + 150, minN + 150);
  const tile = request(
    'GET',
    `${API}/projects/${id}/layers/planning-zones/tiles/17/${x}/${y}`,
    state,
  );
  assert.equal(tile.status, 200);
  const alpha = pngAlpha(tile.rawBody!);
  assert.ok(alpha.some((value) => value > 0 && value < 200));
});
