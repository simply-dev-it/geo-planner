import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { Bounds, Project, ResolvedParcel } from 'geo-planner-api';

import { RuntimeConfigService } from '../../core/runtime-config/runtime-config';
import { ParcelInspectionState } from './parcel-inspection-state';

const URL = '/api/v1/parcels/intersections';
const json = { headers: { 'Content-Type': 'application/json' } };
const bounds: Bounds = [642000, 213000, 642100, 213100];

function parcel(id: string, overrides: Partial<ResolvedParcel> = {}): ResolvedParcel {
  return {
    id,
    geometry: {
      type: 'Polygon',
      crs: 'EPSG:2180',
      axisOrder: 'easting-northing',
      coordinates: [
        [
          [642010, 213010],
          [642020, 213010],
          [642020, 213020],
          [642010, 213020],
          [642010, 213010],
        ],
      ],
    },
    crs: 'EPSG:2180',
    axisOrder: 'easting-northing',
    source: 'UNKNOWN_CODE',
    sourceDataDate: null,
    limitations: [],
    ...overrides,
  };
}

function project(id = 'p1'): Project {
  return {
    id,
    name: 'Test',
    createdAt: '2026-01-02T03:04:05Z',
    parcelIds: ['999999_9.9999.1'],
    workingExtent: {
      crs: 'EPSG:2180',
      axisOrder: 'easting-northing',
      bounds,
      widthMetres: 100,
      heightMetres: 100,
      envelopeAreaSquareMetres: 10000,
    },
    selectedParcels: [
      {
        ...parcel('999999_9.9999.1', { parcelNumber: '101/1' }),
        inputId: '999999_9.9999.1',
        status: 'resolved',
        candidateIds: [],
      },
    ],
    previewFingerprint: `v1:sha256:${'a'.repeat(64)}`,
    provenance: { provider: 'fixture', sourceDataDate: null, limitations: [] },
  };
}

function result(status: string, candidates: ResolvedParcel[]) {
  return {
    status,
    workingExtent: { crs: 'EPSG:2180', axisOrder: 'easting-northing', bounds },
    candidates,
    provenance: { provider: 'fixture', sourceDataDate: null, limitations: [] },
  };
}

describe('ParcelInspectionState', () => {
  let state: ParcelInspectionState;
  let http: HttpTestingController;
  const subject = '999999_9.9999.1';
  const other = '999999_9.9999.2';

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        ParcelInspectionState,
        { provide: RuntimeConfigService, useValue: { value: { apiBaseUrl: '/api' } } },
      ],
    });
    http = TestBed.inject(HttpTestingController);
    state = TestBed.inject(ParcelInspectionState);
  });

  afterEach(() => {
    TestBed.resetTestingModule();
    http.verify({ ignoreCancelled: true });
  });

  it('reads neighbours once for the project rectangle and excludes project parcels', () => {
    state.open(project());
    expect(state.notice()?.text).toContain('Wczytywanie');
    const request = http.expectOne(URL);
    expect(request.request.body.workingExtent.bounds).toEqual(bounds);
    request.flush(result('complete', [parcel(subject), parcel(other)]), json);
    expect(state.neighbourRows()).toEqual([{ id: other, label: '2' }]);
    expect(state.notice()).toBeNull();
    state.toggle(other);
    state.toggle(subject);
    http.expectNone(URL);
  });

  it.each([
    ['truncated', [parcel(other)], 'Lista niepełna'],
    ['complete', [], 'nie zwróciło sąsiednich'],
    ['unavailable', [], 'Brak danych'],
  ])('distinguishes a %s result', (status, candidates, text) => {
    state.open(project());
    http.expectOne(URL).flush(result(status, candidates), json);
    expect(state.notice()?.text).toContain(text);
    expect(state.notice()?.retry).toBeUndefined();
  });

  it('keeps project parcels after a failure or an invalid response and retries on request', () => {
    state.open(project());
    http.expectOne(URL).flush({}, { status: 503, statusText: 'Unavailable' });
    expect(state.load()).toBe('failed');
    expect(state.notice()?.retry).toBe(true);
    expect(state.rows()).toEqual([{ id: subject, label: '101/1' }]);
    state.loadNeighbours();
    http.expectOne(URL).flush({ status: 'complete' }, json);
    expect(state.load()).toBe('failed');
    state.loadNeighbours();
    state.loadNeighbours();
    http.expectOne(URL).flush(result('complete', [parcel(other)]), json);
    expect(state.neighbourRows()).toHaveLength(1);
  });

  it('adds context only to repeated numbers, and the identity when the context repeats too', () => {
    state.open(project());
    http
      .expectOne(URL)
      .flush(
        result('complete', [
          parcel('999999_9.9998.1', { parcelNumber: '101/1', contextLabel: 'Jeziorna' }),
          parcel('999999_9.9997.5', { parcelNumber: '7', contextLabel: 'Dąbrowa' }),
          parcel('999999_9.9997.6', { parcelNumber: '7', contextLabel: 'Dąbrowa' }),
          parcel('999999_9.9997.8', { parcelNumber: '8', contextLabel: 'Dąbrowa' }),
        ]),
        json,
      );
    expect(state.rows()).toEqual([{ id: subject, label: '101/1', context: subject }]);
    expect(state.neighbourRows()).toEqual([
      { id: '999999_9.9998.1', label: '101/1', context: 'Jeziorna' },
      { id: '999999_9.9997.5', label: '7', context: '999999_9.9997.5' },
      { id: '999999_9.9997.6', label: '7', context: '999999_9.9997.6' },
      { id: '999999_9.9997.8', label: '8' },
    ]);
  });

  it('separates source data from derived values and never fills missing ones', () => {
    state.open(project());
    http.expectOne(URL).flush(result('complete', [parcel(other)]), json);
    state.toggle(subject);
    const details = state.details();
    expect(details?.role).toBe('Działka projektu');
    expect(details?.sections.map((section) => section.title)).toEqual([
      'Dane źródłowe',
      'Wyliczone z geometrii',
    ]);
    const source = Object.fromEntries(
      (details?.sections[0].rows ?? []).map((r) => [r.label, r.value]),
    );
    expect(source).toEqual({
      Położenie: 'brak danych',
      Identyfikator: subject,
      Źródło: 'UNKNOWN_CODE',
      'Stan danych': 'nieznany',
      Odczyt: 'zapis projektu 2026\u201101\u201102',
    });
    expect(details?.sections[1].rows[0].value).toBe('100\u00a0m² · 0,01\u00a0ha');
    state.toggle(other);
    expect(state.details()?.role).toContain('sąsiednia');
  });

  it('toggles and clears, ignores unknown identities, and resets for another project', () => {
    state.open(project());
    const first = http.expectOne(URL);
    state.toggle('missing');
    expect(state.selected()).toBeNull();
    state.toggle(subject);
    expect(state.selected()).toBe(subject);
    state.toggle(subject);
    expect(state.selected()).toBeNull();
    state.toggle(subject);
    state.clear();
    expect(state.details()).toBeNull();
    state.toggle(subject);
    state.open(project('p2'));
    expect(first.cancelled).toBe(true);
    expect(state.selected()).toBeNull();
    http.expectOne(URL).flush(result('complete', []), json);
  });
});
