import { EvidenceLayerId, Project, ProjectLayer } from 'geo-planner-api';
import { LayerLegend, LayerRow, SourceItem } from 'ui';

/** Plain-language meaning of each catalogue layer. */
const DESCRIPTIONS: Record<EvidenceLayerId, string> = {
  ortho: 'Zdjęcie lotnicze terenu.',
  'planning-zones': 'Strefy planistyczne z planu ogólnego gminy.',
  ouz: 'Obszar uzupełnienia zabudowy wyznaczony w planie ogólnym.',
  egib: 'Obrysy budynków i numery działek z ewidencji gruntów i budynków.',
  'land-classes': 'Użytki gruntowe i kontury klasyfikacyjne z ewidencji.',
  addresses: 'Nazwy ulic i punkty adresowe.',
  power: 'Sieć elektroenergetyczna z ewidencji uzbrojenia terenu.',
  water: 'Sieć wodociągowa z ewidencji uzbrojenia terenu.',
  sewer: 'Sieć kanalizacyjna z ewidencji uzbrojenia terenu.',
  parcels: 'Działki wybrane do projektu.',
};

/** Miniatures matching the colours actually drawn by each layer. */
const LEGENDS: Record<EvidenceLayerId, LayerLegend> = {
  ortho: { kind: 'image', color: '#7d9a5b' },
  'planning-zones': { kind: 'fill', color: '#5f8f68', accent: '#d4a72c' },
  ouz: { kind: 'dashed', color: '#5269a5' },
  egib: { kind: 'outline', color: '#c00000', accent: '#000080' },
  'land-classes': { kind: 'line', color: '#20b020' },
  addresses: { kind: 'label', color: '#1f2f6b' },
  power: { kind: 'line', color: '#f00000' },
  water: { kind: 'line', color: '#8080f0' },
  sewer: { kind: 'line', color: '#a07050' },
  parcels: { kind: 'outline', color: '#a65b00' },
};

const HELP = {
  sourceDate: 'Data stanu danych podana przez dostawcę. Nie jest datą pobrania.',
  crs: 'Układ współrzędnych. EPSG:2180 to PUWG 1992, współrzędne w metrach.',
} as const;

/**
 * One compact set of facts per layer: meaning, source and its own limitations. CRS and
 * attribution are common to the project and the map, so they are not repeated here.
 */
export function layerInfo(layer: ProjectLayer): string[] {
  const p = layer.provenance;
  const dates = [
    `stan danych ${p.sourceDataDate ?? 'nieznany'}`,
    ...(p.acquiredAt ? [`pobrano ${p.acquiredAt.slice(0, 10)}`] : []),
  ].join(', ');
  return [
    DESCRIPTIONS[layer.id],
    `Źródło: ${p.dataset} · ${dates}.`,
    ...layer.warnings.map((warning) => `⚠ ${warning}`),
  ];
}

export function layerRow(
  layer: ProjectLayer,
  state: { busy: boolean; error: string | null; renderFailed: boolean },
): LayerRow {
  const renderFailed = state.renderFailed && layer.visible;
  return {
    id: layer.id,
    label: layer.label,
    visible: layer.visible,
    status: renderFailed ? 'render_failed' : layer.readiness,
    legend: LEGENDS[layer.id],
    statusDetail: renderFailed
      ? 'Obraz warstwy nie został wczytany. Pozostałe warstwy działają.'
      : layer.statusDetail,
    info: layerInfo(layer),
    busy: state.busy,
    error: state.error,
  };
}

/** Project-level provenance; per-layer facts live only in each layer's status tip. */
export function projectSourceItems(project: Project): SourceItem[] {
  const p = project.provenance;
  return [
    { label: 'Dostawca', value: p.provider },
    { label: 'Data źródła', value: p.sourceDataDate ?? 'nieznana', help: HELP.sourceDate },
    { label: 'CRS', value: 'EPSG:2180', help: HELP.crs },
    ...(p.attribution ? [{ label: 'Atrybucja', value: p.attribution }] : []),
  ];
}

export function projectSourceNotes(project: Project): string[] {
  return [
    ...project.provenance.limitations,
    'Podgląd poglądowy. Nie potwierdza granic ani stanu prawnego.',
  ];
}
