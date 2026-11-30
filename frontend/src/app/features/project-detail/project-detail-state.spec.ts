import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';

import { RuntimeConfigService } from '../../core/runtime-config/runtime-config';
import { noticeSections } from './layer-rows';
import { ProjectDetailState } from './project-detail-state';

const json = { headers: { 'Content-Type': 'application/json' } };
const extent = {
  crs: 'EPSG:2180',
  axisOrder: 'easting-northing',
  bounds: [100, 200, 200, 300],
  widthMetres: 100,
  heightMetres: 100,
  envelopeAreaSquareMetres: 10000,
};

function layer(id: string, overrides: Record<string, unknown> = {}) {
  return {
    id,
    label: id,
    kind: id === 'parcels' ? 'project-parcels' : 'raster',
    visible: true,
    defaultVisible: true,
    readiness: 'ready',
    statusDetail: null,
    provenance: {
      provider: 'SYNTHETIC_FIXTURE',
      dataset: 'fixture',
      sourceDataDate: null,
      acquiredAt: null,
      crs: 'EPSG:2180',
      extent: null,
      attribution: null,
      resolution: null,
    },
    warnings: [],
    ...overrides,
  };
}

describe('ProjectDetailState', () => {
  let state: ProjectDetailState;
  let http: HttpTestingController;
  const id = '0b6a9a3e-2c1d-4f5e-8a7b-1c2d3e4f5a6b';

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        ProjectDetailState,
        { provide: RuntimeConfigService, useValue: { value: { apiBaseUrl: '/api' } } },
      ],
    });
    http = TestBed.inject(HttpTestingController);
    state = TestBed.inject(ProjectDetailState);
  });

  afterEach(() => {
    TestBed.resetTestingModule();
    http.verify({ ignoreCancelled: true });
  });

  it('rejects a missing or malformed identifier without a request', () => {
    state.open(null);
    expect(state.error()).toBe('Nieprawidłowy identyfikator projektu.');
    state.open('not-a-uuid');
    expect(state.error()).toBe('Nieprawidłowy identyfikator projektu.');
    expect(state.loading()).toBe(false);
    http.expectNone(() => true);
  });

  it('reports a failed load and cancels a superseded request', () => {
    state.open(id);
    expect(state.loading()).toBe(true);
    const first = http.expectOne(`/api/v1/projects/${id}`);
    state.open(id);
    expect(first.cancelled).toBe(true);
    http
      .expectOne(`/api/v1/projects/${id}`)
      .flush({ title: 'Not found' }, { status: 404, statusText: 'Not Found' });
    expect(state.loading()).toBe(false);
    expect(state.project()).toBeNull();
    expect(state.error()).toBe('Nie udało się otworzyć projektu.');
  });

  it('exposes the shared base map tile template', () => {
    expect(state.tileUrl).toBe('/api/v1/map/layers/base-map/tiles/{z}/{x}/{y}');
  });

  describe('evidence layers', () => {
    const project = {
      id,
      name: 'Test',
      createdAt: '2026-01-01T00:00:00Z',
      parcelIds: [],
      workingExtent: extent,
      selectedParcels: [],
      previewFingerprint: `v1:sha256:${'a'.repeat(64)}`,
      provenance: { provider: 'fixture', sourceDataDate: null, limitations: [] },
    };
    const layers = [
      layer('ortho', { readiness: 'no_coverage', statusDetail: 'Brak danych' }),
      layer('ouz', { readiness: 'stale', visible: false }),
      layer('egib'),
      layer('parcels'),
    ];

    function openWithLayers() {
      state.open(id);
      http.expectOne(`/api/v1/projects/${id}`).flush(project, json);
      http.expectOne(`/api/v1/projects/${id}/layers`).flush({ projectId: id, layers }, json);
    }

    it('loads layers after the project and derives drawable overlays and top-first rows', () => {
      openWithLayers();
      expect(state.layersLoad()).toBe('ready');
      expect(state.layersGeneration()).toBe(1);
      expect(state.layerRows().map((row) => row.id)).toEqual(['parcels', 'egib', 'ouz', 'ortho']);
      expect(state.overlays()).toEqual([
        {
          id: 'ouz',
          tileUrl: `/api/v1/projects/${id}/layers/ouz/tiles/{z}/{x}/{y}`,
          visible: false,
        },
        {
          id: 'egib',
          tileUrl: `/api/v1/projects/${id}/layers/egib/tiles/{z}/{x}/{y}`,
          visible: true,
        },
      ]);
      expect(state.parcelsVisible()).toBe(true);
      expect(state.zoomLimitResolution()).toBeNull();
      const ortho = state.layerRows().find((row) => row.id === 'ortho')!;
      expect(ortho.status).toBe('no_coverage');
      expect(ortho.legend?.kind).toBe('image');
      expect(ortho.info?.[0]).toContain('Zdjęcie lotnicze');
      expect(ortho.info?.[1]).toContain('stan danych nieznany');
      const notices = noticeSections(state.project()!, state.layers(), ['GUGiK ORTO WMS']);
      expect(notices.map((section) => [section.id, section.items.length])).toEqual([
        ['warnings', 0],
        ['limitations', 1],
        ['sources', 2],
      ]);
      expect(ortho.info?.join(' ')).not.toContain('⚠');
    });

    it('limits zoom to twice the finest drawable raster resolution', () => {
      const withResolution = (id: string, resolution: number, readiness = 'ready') =>
        layer(id, {
          readiness,
          provenance: { ...layer(id)['provenance'], resolution },
        });
      state.open(id);
      http.expectOne(`/api/v1/projects/${id}`).flush(project, json);
      http.expectOne(`/api/v1/projects/${id}/layers`).flush(
        {
          projectId: id,
          layers: [
            withResolution('ortho', 0.5),
            withResolution('egib', 0.25),
            withResolution('ouz', 0.05, 'failed'),
            layer('parcels'),
          ],
        },
        json,
      );
      expect(state.zoomLimitResolution()).toBe(0.125);
    });

    it('keeps the project usable when the layer list fails and retries on request', () => {
      state.open(id);
      http.expectOne(`/api/v1/projects/${id}`).flush(project, json);
      http
        .expectOne(`/api/v1/projects/${id}/layers`)
        .flush({ title: 'down' }, { status: 503, statusText: 'Unavailable' });
      expect(state.layersLoad()).toBe('failed');
      expect(state.project()).not.toBeNull();
      expect(state.error()).toBeNull();
      state.loadLayers();
      http.expectOne(`/api/v1/projects/${id}/layers`).flush({ projectId: id, layers }, json);
      expect(state.layersLoad()).toBe('ready');
    });

    it('changes visibility only after confirmation and keeps it on failure', () => {
      openWithLayers();
      state.setVisibility('parcels', false);
      expect(state.layerRows()[0]).toMatchObject({ visible: true, busy: true });
      state.setVisibility('parcels', false);
      const put = http.expectOne(`/api/v1/projects/${id}/layers/parcels/visibility`);
      expect(put.request.body).toEqual({ visible: false });
      put.flush(layer('parcels', { visible: false }), json);
      expect(state.parcelsVisible()).toBe(false);
      expect(state.layerRows()[0]).toMatchObject({ visible: false, busy: false });

      state.setVisibility('egib', false);
      http
        .expectOne(`/api/v1/projects/${id}/layers/egib/visibility`)
        .flush({ title: 'down' }, { status: 503, statusText: 'Unavailable' });
      const egib = state.layerRows().find((row) => row.id === 'egib')!;
      expect(egib.visible).toBe(true);
      expect(egib.error).toContain('Nie zapisano');
      expect(state.overlays().find((o) => o.id === 'egib')?.visible).toBe(true);

      state.setVisibility('unknown', true);
      http.expectNone(() => true);
    });

    it('reports a client-side imagery failure for that layer only', () => {
      openWithLayers();
      state.markRenderFailed('egib');
      const rows = state.layerRows();
      expect(rows.find((row) => row.id === 'egib')?.status).toBe('render_failed');
      expect(rows.find((row) => row.id === 'ouz')?.status).toBe('stale');
    });

    it('clears an imagery failure when a later tile of that layer loads', () => {
      openWithLayers();
      state.markRenderFailed('egib');
      state.markRenderRecovered('egib');
      expect(state.layerRows().find((row) => row.id === 'egib')?.status).toBe('ready');
    });
  });
});
