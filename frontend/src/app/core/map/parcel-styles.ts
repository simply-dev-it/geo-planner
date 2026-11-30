import Fill from 'ol/style/Fill.js';
import Stroke from 'ol/style/Stroke.js';
import Style from 'ol/style/Style.js';

import { PARCEL_COLOR } from './parcel-colors';

const CASING = '#ffffff';

function cased(width: number, casing: number, fill?: string): Style[] {
  return [
    new Style({
      ...(fill ? { fill: new Fill({ color: fill }) } : {}),
      stroke: new Stroke({ color: CASING, width: casing }),
    }),
    new Style({ stroke: new Stroke({ color: PARCEL_COLOR, width }) }),
  ];
}

/** Project parcels: the casing keeps contrast on imagery and zones; no fill tints them. */
export const PROJECT_PARCEL_STYLE = cased(2.5, 5.5);
export const SELECTED_PARCEL_STYLE = cased(4.5, 8, 'rgba(194, 24, 122, 0.22)');

/** Faint outlines while creating a project. */
export const CONTEXT_PARCEL_STYLE = [
  new Style({
    fill: new Fill({ color: 'rgba(60, 90, 60, 0.035)' }),
    stroke: new Stroke({ color: 'rgba(65, 90, 65, 0.5)', width: 1 }),
  }),
];

/** Neighbours on a saved map: readable on both imagery and the pale base map. */
export const NEIGHBOUR_PARCEL_STYLE = [
  new Style({ stroke: new Stroke({ color: 'rgba(41, 37, 36, 0.55)', width: 2.5 }) }),
  new Style({ stroke: new Stroke({ color: CASING, width: 1.2, lineDash: [4, 3] }) }),
];
