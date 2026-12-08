import { Project, ResolvedParcel } from 'geo-planner-api';
import { ParcelDetails, ParcelNotice } from 'ui';

import { areaLabel } from '../../core/map/area-summary';
import { parcelArea } from '../../core/map/parcel-geometry';
import { parcelNumber } from '../project-creation/working-area';
import type { NeighboursLoad } from './parcel-inspection-state';

export type InspectedParcel = ResolvedParcel & { role: 'project' | 'neighbour' };

const MISSING = 'brak danych';
/** Plain names of known sources; unknown codes stay verbatim. */
const SOURCES: Partial<Record<string, string>> = {
  ARCHIVED_GUGIK_ULDK: 'ULDK GUGiK (archiwum)',
  CAPTURED_GUGIK_EGIB: 'EGiB GUGiK (pobrany wycinek)',
  GUGIK_EGIB_WFS: 'EGiB GUGiK',
  GUGIK_ULDK: 'ULDK GUGiK',
  SYNTHETIC_FIXTURE: 'dane testowe',
};

/** Keeps source attributes and derived values in separate sections; nothing is inferred. */
export function parcelDetails(parcel: InspectedParcel, project: Project): ParcelDetails {
  const subject = parcel.role === 'project';
  return {
    id: parcel.id,
    title: `Działka ${parcel.parcelNumber ?? parcelNumber(parcel.id)}`,
    role: subject ? 'Działka projektu' : 'Działka sąsiednia — spoza projektu',
    sections: [
      {
        title: 'Dane źródłowe',
        rows: [
          { label: 'Położenie', value: parcel.contextLabel ?? MISSING },
          { label: 'Identyfikator', value: parcel.id },
          { label: 'Źródło', value: SOURCES[parcel.source] ?? parcel.source },
          { label: 'Stan danych', value: parcel.sourceDataDate ?? 'nieznany' },
          {
            label: 'Odczyt',
            value: subject
              ? `zapis projektu ${project.createdAt.slice(0, 10).replaceAll('-', '\u2011')}`
              : 'przy otwarciu projektu',
          },
        ],
      },
      {
        title: 'Wyliczone z geometrii',
        rows: [
          { label: 'Powierzchnia (orientacyjna)', value: areaLabel(parcelArea(parcel.geometry)) },
        ],
      },
    ],
  };
}

export function neighbourNotice(load: NeighboursLoad, count: number): ParcelNotice | null {
  switch (load) {
    case 'loading':
      return { text: 'Wczytywanie sąsiednich działek…', tone: 'info' };
    case 'truncated':
      return {
        text: 'Lista niepełna — źródło nie zwróciło wszystkich działek.',
        tone: 'warning',
      };
    case 'unavailable':
      return { text: 'Brak danych o sąsiednich działkach dla tego obszaru.', tone: 'info' };
    case 'failed':
      return {
        text: 'Nie udało się wczytać sąsiednich działek.',
        tone: 'warning',
        retry: true,
      };
    case 'complete':
      return count
        ? null
        : { text: 'Źródło nie zwróciło sąsiednich działek w tym obszarze.', tone: 'info' };
    default:
      return null;
  }
}
