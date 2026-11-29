import { EvidenceLayerId, Project, ProjectLayer } from 'geo-planner-api';
import { LayerLegend, LayerRow } from 'ui';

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

/** Project provenance in a few short lines; layer facts live in each layer's status tip. */
export function projectSourceLines(project: Project): string[] {
  const p = project.provenance;
  return [
    `Działki: ${p.provider} · stan danych ${p.sourceDataDate ?? 'nieznany'}.`,
    'Podgląd poglądowy — nie potwierdza granic ani stanu prawnego.',
    ...p.limitations,
  ];
}
