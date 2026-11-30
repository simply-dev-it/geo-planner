import { EvidenceLayerId, Project, ProjectLayer, Provenance } from 'geo-planner-api';
import { LayerLegend, LayerRow, NoticeSection } from 'ui';

import { PARCEL_COLOR } from '../../core/map/parcel-colors';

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
  parcels: { kind: 'outline', color: PARCEL_COLOR },
};

/**
 * Meaning and source of one layer for its status tip. Warnings, CRS and attribution are
 * gathered once in the sources bar, so they are not repeated here.
 */
export function layerInfo(layer: ProjectLayer): string[] {
  const p = layer.provenance;
  const dates = [
    `stan danych ${p.sourceDataDate ?? 'nieznany'}`,
    ...(p.acquiredAt ? [`pobrano ${p.acquiredAt.slice(0, 10)}`] : []),
  ].join(', ');
  return [DESCRIPTIONS[layer.id], `Źródło: ${p.dataset} · ${dates}.`];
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

/**
 * Everything that is not about a single layer's status, in one place: deduplicated layer
 * warnings (with the layers they apply to), project limitations and sources.
 */
export function noticeSections(
  project: Project,
  layers: readonly ProjectLayer[],
  attributions: readonly string[],
  neighbours: Provenance | null = null,
): NoticeSection[] {
  const warnings = new Map<string, string[]>();
  for (const layer of [...layers].reverse())
    for (const warning of layer.warnings)
      warnings.set(warning, [...(warnings.get(warning) ?? []), layer.label]);
  const p = project.provenance;
  return [
    {
      id: 'warnings',
      title: 'Ostrzeżenia warstw',
      counted: true,
      open: true,
      items: [...warnings].map(([text, labels]) => ({ text, detail: labels.join(', ') })),
    },
    {
      id: 'limitations',
      title: 'Ograniczenia projektu',
      counted: true,
      items: [
        { text: 'Podgląd poglądowy — nie potwierdza granic ani stanu prawnego.' },
        ...[...new Set([...p.limitations, ...(neighbours?.limitations ?? [])])].map((text) => ({
          text,
        })),
      ],
    },
    {
      id: 'sources',
      title: 'Źródła',
      items: [
        { text: `Działki: ${p.provider}`, detail: `stan danych ${p.sourceDataDate ?? 'nieznany'}` },
        ...(neighbours
          ? [
              {
                text: `Sąsiednie działki: ${neighbours.provider}`,
                detail: `stan danych ${neighbours.sourceDataDate ?? 'nieznany'}`,
              },
            ]
          : []),
        ...attributions.map((text) => ({ text })),
      ],
    },
  ];
}
