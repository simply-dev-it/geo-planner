import { Bounds, SpatialGeometry } from 'geo-planner-api';

import { SideMargins, parcelArea, rectangleArea, sideMargins } from './parcel-geometry';

export interface AreaSummary {
  /** Project rectangle, e.g. "16,0 ha". */
  area: string;
  /** Summed indicative parcel area; null without parcels. */
  parcels: string | null;
  /** Space between the parcels and the rectangle; null without parcels. */
  margin: string | null;
}

/** Margins closer than this are shown as equal. */
const SAME_MARGIN_METRES = 0.1;

function number(value: number, digits: number): string {
  return value.toLocaleString('pl-PL', {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  });
}

export function hectares(squareMetres: number): string {
  const value = squareMetres / 10_000;
  return `${number(value, value < 10 ? 2 : 1)}\u00a0ha`;
}

/** Square metres, plus hectares when they would not round to nothing. */
export function areaLabel(squareMetres: number): string {
  const metres = `${number(squareMetres, 0)}\u00a0m²`;
  return squareMetres < 100 ? metres : `${metres} · ${hectares(squareMetres)}`;
}

export function marginLabel(margins: SideMargins): string {
  const values = Object.values(margins);
  const min = Math.min(...values);
  if (min < -SAME_MARGIN_METRES) return 'działki wychodzą poza obszar';
  const label = `${Math.max(0, Math.round(min)).toLocaleString('pl-PL')} m`;
  return Math.max(...values) - min <= SAME_MARGIN_METRES
    ? `${label} z każdej strony`
    : `od ${label}`;
}

export function areaSummary(geometries: readonly SpatialGeometry[], bounds: Bounds): AreaSummary {
  const margins = sideMargins(geometries, bounds);
  return {
    area: hectares(rectangleArea(bounds)),
    parcels: geometries.length
      ? hectares(geometries.reduce((sum, geometry) => sum + parcelArea(geometry), 0))
      : null,
    margin: margins && marginLabel(margins),
  };
}
