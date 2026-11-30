import { CAPTURE_EXTENT, capturedLayer } from './capture-data.js';
import { isSnapshotNeighbourhood } from './snapshot-data.js';
import { publicNeighbourhood } from './public-snapshot.js';
import { createCapturedLayerTile, createSyntheticOutlineTile } from './snapshot-map.js';

export type EvidenceLayerId =
  | 'ortho'
  | 'planning-zones'
  | 'ouz'
  | 'egib'
  | 'land-classes'
  | 'addresses'
  | 'power'
  | 'water'
  | 'sewer'
  | 'parcels';

type Readiness = 'ready' | 'stale' | 'pending' | 'no_coverage' | 'failed' | 'unavailable';
type Bounds = readonly [number, number, number, number];

interface CatalogueEntry {
  readonly id: EvidenceLayerId;
  readonly label: string;
  readonly kind: 'raster' | 'project-parcels';
  readonly defaultVisible: boolean;
  readonly dataset: string;
  readonly warnings: readonly string[];
}

/** Fixed bottom-to-top render order and LAYER-001 default visibility. */
const CATALOGUE: readonly CatalogueEntry[] = [
  {
    id: 'ortho',
    label: 'Ortofotomapa',
    kind: 'raster',
    defaultVisible: true,
    dataset: 'GUGiK ORTO · Raster',
    warnings: ['Obraz poglądowy; data zdjęcia może różnić się od stanu w terenie.'],
  },
  {
    id: 'planning-zones',
    label: 'Strefy planu ogólnego',
    kind: 'raster',
    defaultVisible: true,
    dataset: 'APP · StrefaPlanistyczna',
    warnings: ['Podgląd planu nie rozstrzyga o prawie zabudowy.'],
  },
  {
    id: 'ouz',
    label: 'OUZ',
    kind: 'raster',
    defaultVisible: false,
    dataset: 'APP · ObszarUzupelnieniaZabudowy',
    warnings: ['Podgląd planu nie rozstrzyga o prawie zabudowy.'],
  },
  {
    id: 'egib',
    label: 'Budynki i numery EGiB',
    kind: 'raster',
    defaultVisible: true,
    dataset: 'KIEG · budynki, numery_dzialek',
    warnings: ['Raster poglądowy; nie zastępuje wypisu z ewidencji.'],
  },
  {
    id: 'land-classes',
    label: 'Użytki i klasy gruntów',
    kind: 'raster',
    defaultVisible: false,
    dataset: 'KIEG · uzytki, kontury',
    warnings: ['Oznaczenia nie zastępują wypisu z EGiB ani nie dają udziałów powierzchni.'],
  },
  {
    id: 'addresses',
    label: 'Nazwy ulic i adresy GUGiK',
    kind: 'raster',
    defaultVisible: false,
    dataset: 'KINA · prg-adresy, prg-ulice, prg-place',
    warnings: [],
  },
  {
    id: 'power',
    label: 'Sieć elektroenergetyczna',
    kind: 'raster',
    defaultVisible: false,
    dataset: 'KIUT · elektroenergetyczna',
    warnings: ['Położenie sieci poglądowe; nie potwierdza kompletności ani dokładności.'],
  },
  {
    id: 'water',
    label: 'Wodociąg',
    kind: 'raster',
    defaultVisible: false,
    dataset: 'KIUT · wodociągowa',
    warnings: ['Położenie sieci poglądowe; nie potwierdza kompletności ani dokładności.'],
  },
  {
    id: 'sewer',
    label: 'Kanalizacja',
    kind: 'raster',
    defaultVisible: false,
    dataset: 'KIUT · kanalizacyjna',
    warnings: ['Położenie sieci poglądowe; nie potwierdza kompletności ani dokładności.'],
  },
  {
    id: 'parcels',
    label: 'Działki projektu',
    kind: 'project-parcels',
    defaultVisible: true,
    dataset: 'Wybrane działki projektu',
    warnings: ['Granice poglądowe; nie są rozstrzygnięciem ewidencyjnym.'],
  },
];

const LAYER_IDS = new Set<string>(CATALOGUE.map((entry) => entry.id));
const NOT_DELIVERED = 'Pozyskiwanie tej warstwy nie jest jeszcze dostępne w symulatorze.';

export function isEvidenceLayerId(value: string): value is EvidenceLayerId {
  return LAYER_IDS.has(value);
}

interface LayerState {
  readonly readiness: Readiness;
  readonly statusDetail: string | null;
  readonly provider: string;
  readonly sourceDataDate: string | null;
  readonly acquiredAt: string | null;
  readonly extent: Bounds | null;
  readonly attribution: string | null;
  /** Artifact ground sample distance in metres per pixel; null for vectors or no artifact. */
  readonly resolution: number | null;
  readonly dataset?: string;
  readonly extraWarnings?: readonly string[];
}

interface SimulatedProject {
  readonly workingExtent: Readonly<Record<string, unknown>>;
  readonly selectedParcels: readonly Readonly<Record<string, unknown>>[];
  readonly provenance: Readonly<Record<string, unknown>>;
}

function projectBounds(project: SimulatedProject): Bounds {
  const bounds = project.workingExtent['bounds'] as readonly number[];
  return [bounds[0]!, bounds[1]!, bounds[2]!, bounds[3]!];
}

function overlaps(a: Bounds, b: Bounds): boolean {
  return a[2] > b[0] && a[0] < b[2] && a[3] > b[1] && a[1] < b[3];
}

function intersection(a: Bounds, b: Bounds): Bounds {
  return [Math.max(a[0], b[0]), Math.max(a[1], b[1]), Math.min(a[2], b[2]), Math.min(a[3], b[3])];
}

function isRealDataArea(bounds: Bounds): boolean {
  return isSnapshotNeighbourhood(bounds) || publicNeighbourhood(bounds);
}

function unavailable(provider: string): LayerState {
  return {
    readiness: 'unavailable',
    statusDetail: NOT_DELIVERED,
    provider,
    sourceDataDate: null,
    acquiredAt: null,
    extent: null,
    attribution: null,
    resolution: null,
  };
}

function parcelsState(project: SimulatedProject, bounds: Bounds): LayerState {
  const provenance = project.provenance;
  const empty = project.selectedParcels.length === 0;
  return {
    readiness: 'ready',
    statusDetail: null,
    provider: String(provenance['provider'] ?? 'SYNTHETIC_FIXTURE'),
    sourceDataDate: (provenance['sourceDataDate'] as string | null | undefined) ?? null,
    acquiredAt: null,
    extent: bounds,
    attribution: (provenance['attribution'] as string | undefined) ?? null,
    resolution: null,
    ...(empty ? { extraWarnings: ['Projekt nie ma wybranych działek.'] } : {}),
  };
}

const CAPTURED_PROVIDERS = new Set([
  'GUGIK_ORTO_WMS',
  'GUGIK_KIEG_WMS',
  'GUGIK_KIUT_WMS',
  'GUGIK_KINA_WMS',
  'APP_PLAN_GML',
]);

/**
 * Real public areas: one-off captured GUGiK layers exist only inside the 512 × 512 m capture
 * around the Ciężkowice parcels; nothing is invented outside it.
 */
function realAreaState(id: EvidenceLayerId, project: SimulatedProject, bounds: Bounds): LayerState {
  if (id === 'parcels') return parcelsState(project, bounds);
  const captured = capturedLayer(id);
  if (!captured) return unavailable('GUGIK');
  if (!overlaps(bounds, CAPTURE_EXTENT))
    return {
      readiness: 'no_coverage',
      statusDetail: 'Pobrany wycinek nie obejmuje obszaru projektu.',
      provider: captured.provider,
      sourceDataDate: null,
      acquiredAt: null,
      extent: null,
      attribution: null,
      resolution: null,
    };
  const partial =
    bounds[0] < CAPTURE_EXTENT[0] ||
    bounds[1] < CAPTURE_EXTENT[1] ||
    bounds[2] > CAPTURE_EXTENT[2] ||
    bounds[3] > CAPTURE_EXTENT[3];
  return {
    readiness: 'ready',
    statusDetail: null,
    provider: captured.provider,
    dataset: captured.dataset,
    sourceDataDate: captured.sourceDataDate,
    acquiredAt: captured.acquiredAt,
    extent: intersection(bounds, CAPTURE_EXTENT),
    attribution: captured.attribution,
    resolution: captured.resolution,
    ...(partial ? { extraWarnings: ['Dane pokrywają tylko część obszaru projektu.'] } : {}),
  };
}

const SYNTHETIC_ACQUIRED_AT = '2026-01-01T00:00:00Z';

/** Deterministic fictional states that exercise every readiness presentation. */
function syntheticState(
  id: EvidenceLayerId,
  project: SimulatedProject,
  bounds: Bounds,
): LayerState {
  const base = {
    provider: 'SYNTHETIC_FIXTURE',
    sourceDataDate: null,
    acquiredAt: null,
    extent: null,
    attribution: null,
    resolution: null,
  };
  switch (id) {
    case 'parcels':
      return parcelsState(project, bounds);
    case 'egib':
      return {
        ...base,
        readiness: 'ready',
        statusDetail: null,
        sourceDataDate: '2026-01-01',
        acquiredAt: SYNTHETIC_ACQUIRED_AT,
        extent: bounds,
        attribution: 'Synthetic fixture only; no external map source.',
        resolution: 0.5,
      };
    case 'ouz':
      return {
        ...base,
        readiness: 'stale',
        statusDetail: 'Dane pozyskano dla wcześniejszego obszaru; wymagają odświeżenia.',
        sourceDataDate: '2025-06-01',
        acquiredAt: '2025-06-02T00:00:00Z',
        extent: bounds,
        attribution: 'Synthetic fixture only; no external map source.',
        resolution: 0.5,
      };
    case 'planning-zones':
      return {
        ...base,
        readiness: 'failed',
        statusDetail: 'Źródło zwróciło nieprawidłową odpowiedź; brak użytecznych danych.',
      };
    case 'land-classes':
    case 'ortho':
      return {
        ...base,
        readiness: 'no_coverage',
        statusDetail: 'Źródło nie ma danych dla obszaru projektu.',
      };
    case 'addresses':
      return {
        ...base,
        readiness: 'pending',
        statusDetail: 'Warstwa jest przygotowywana.',
      };
    default:
      return unavailable('SYNTHETIC_FIXTURE');
  }
}

export function projectLayers(
  project: SimulatedProject,
  visibility: ReadonlyMap<EvidenceLayerId, boolean> | undefined,
): readonly Readonly<Record<string, unknown>>[] {
  const bounds = projectBounds(project);
  const real = isRealDataArea(bounds);
  return CATALOGUE.map((entry) => {
    const state = real
      ? realAreaState(entry.id, project, bounds)
      : syntheticState(entry.id, project, bounds);
    return {
      id: entry.id,
      label: entry.label,
      kind: entry.kind,
      visible: visibility?.get(entry.id) ?? entry.defaultVisible,
      defaultVisible: entry.defaultVisible,
      readiness: state.readiness,
      statusDetail: state.statusDetail,
      provenance: {
        provider: state.provider,
        dataset: state.dataset ?? entry.dataset,
        sourceDataDate: state.sourceDataDate,
        acquiredAt: state.acquiredAt,
        crs: 'EPSG:2180',
        extent: state.extent ? [...state.extent] : null,
        attribution: state.attribution,
        resolution: state.resolution,
      },
      warnings: [...entry.warnings, ...(state.extraWarnings ?? [])],
    };
  });
}

export interface LayerTile {
  readonly body: Buffer;
  readonly attribution: string;
  readonly marker: string;
}

/** Returns a tile for a drawable raster layer, or undefined when nothing can be drawn. */
export function projectLayerTile(
  project: SimulatedProject,
  layerId: EvidenceLayerId,
  z: number,
  x: number,
  y: number,
): LayerTile | undefined {
  const layer = projectLayers(project, undefined).find((entry) => entry['id'] === layerId);
  if (
    !layer ||
    layer['kind'] !== 'raster' ||
    (layer['readiness'] !== 'ready' && layer['readiness'] !== 'stale')
  )
    return undefined;
  const provenance = layer['provenance'] as Record<string, unknown>;
  if (CAPTURED_PROVIDERS.has(String(provenance['provider']))) {
    return {
      body: createCapturedLayerTile(layerId, z, x, y),
      attribution: String(provenance['attribution']),
      marker: 'captured-ciezkowice-layer-256px-png',
    };
  }
  return {
    body:
      layerId === 'ouz'
        ? createSyntheticOutlineTile(z, x, y, [110, 40, 160], 120)
        : createSyntheticOutlineTile(z, x, y),
    attribution: 'Synthetic fixture only; no external map source.',
    marker: 'synthetic-outline-overlay-256px-png',
  };
}
