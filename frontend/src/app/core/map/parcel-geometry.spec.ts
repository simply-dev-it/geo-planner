import { Position, SpatialGeometry } from 'geo-planner-api';

import { areaLabel, areaSummary, hectares, marginLabel } from './area-summary';
import { gridScale, parcelArea, rectangleArea, sideMargins } from './parcel-geometry';

const square = (x: number, y: number, size: number): Position[] => [
  [x, y],
  [x + size, y],
  [x + size, y + size],
  [x, y + size],
  [x, y],
];
const spatial = { crs: 'EPSG:2180', axisOrder: 'easting-northing' } as const;
const polygon = (...coordinates: Position[][]): SpatialGeometry => ({
  ...spatial,
  type: 'Polygon',
  coordinates,
});

/** Outermost vertices of archived parcels 1095/1 and 1174, closed into triangles with an inner point. */
const CIEZKOWICE = [
  polygon([
    [642496.154, 213637.985],
    [642539.856, 213594.011],
    [642663.2, 213700],
    [642496.154, 213637.985],
  ]),
  polygon([
    [642836.193, 213936.716],
    [642770.309, 213974.779],
    [642718.5, 213900],
    [642836.193, 213936.716],
  ]),
];

describe('parcel geometry', () => {
  it('subtracts holes and sums every part of a multipolygon', () => {
    const k = gridScale(642_050) ** 2;
    const holed = polygon(square(642_000, 213_000, 100), square(642_010, 213_010, 10));
    expect(parcelArea(holed) * k).toBeCloseTo(9_900, 4);
    const multi: SpatialGeometry = {
      ...spatial,
      type: 'MultiPolygon',
      coordinates: [[square(642_000, 213_000, 10)], [square(642_090, 213_000, 10)]],
    };
    expect(parcelArea(multi) * k).toBeCloseTo(200, 4);
  });

  it('corrects the projection scale', () => {
    expect(gridScale(500_000)).toBe(0.9993);
    // Ciężkowice: 20 m on the grid is about 20.009 m on the ground.
    expect(20 / gridScale(642_657)).toBeCloseTo(20.009, 3);
    expect(26_154.5 / gridScale(642_657) ** 2).toBeCloseTo(26_178, -0.5);
  });

  it('reproduces the reported 380 × 421 m project with a 20 m margin', () => {
    const bounds: [number, number, number, number] = [
      642476.154, 213574.011, 642856.193, 213994.779,
    ];
    expect(bounds[2] - bounds[0]).toBeCloseTo(380.039, 3);
    expect(bounds[3] - bounds[1]).toBeCloseTo(420.768, 3);
    const margins = sideMargins(CIEZKOWICE, bounds);
    expect(margins).not.toBeNull();
    for (const value of Object.values(margins ?? {})) expect(value).toBeCloseTo(20, 3);
    expect(hectares(rectangleArea(bounds))).toBe('16,0\u00a0ha');
    expect(areaSummary(CIEZKOWICE, bounds).margin).toBe('20 m z każdej strony');
  });

  it('labels uneven, touching and exceeded margins and small areas', () => {
    expect(marginLabel({ west: 5, south: 30, east: 12, north: 9 })).toBe('od 5 m');
    expect(marginLabel({ west: 0, south: 0, east: 0, north: 0 })).toBe('0 m z każdej strony');
    expect(marginLabel({ west: -3, south: 30, east: 12, north: 9 })).toBe(
      'działki wychodzą poza obszar',
    );
    expect(areaLabel(4.2)).toBe('4\u00a0m²');
    expect(areaLabel(9_290)).toMatch(/^9\s?290\sm² · 0,93\sha$/);
    expect(areaSummary([], [0, 0, 100, 100])).toMatchObject({ parcels: null, margin: null });
  });
});
