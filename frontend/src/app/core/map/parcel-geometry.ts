import { Bounds, Position, SpatialGeometry } from 'geo-planner-api';

/** PL-1992 (EPSG:2180) projection constants; RADIUS is a mean Gaussian radius for Poland. */
const CENTRAL_SCALE = 0.9993;
const FALSE_EASTING = 500_000;
const RADIUS = 6_382_000;

/** Distance from the parcels' common envelope to each side; negative when it sticks out. */
export interface SideMargins {
  west: number;
  south: number;
  east: number;
  north: number;
}

function polygons(geometry: SpatialGeometry): readonly Position[][][] {
  return geometry.type === 'Polygon' ? [geometry.coordinates] : geometry.coordinates;
}

function ringArea(ring: readonly Position[]): number {
  // Shift the origin first: national-grid coordinates would lose precision in the sum.
  const [x0, y0] = ring[0] ?? [0, 0];
  let sum = 0;
  let [ax, ay] = ring.at(-1) ?? [0, 0];
  for (const [bx, by] of ring) {
    sum += (ax - x0) * (by - y0) - (bx - x0) * (ay - y0);
    [ax, ay] = [bx, by];
  }
  return Math.abs(sum) / 2;
}

/** Ratio of grid to ground distance at an EPSG:2180 easting. */
export function gridScale(easting: number): number {
  const x = (easting - FALSE_EASTING) / CENTRAL_SCALE;
  return CENTRAL_SCALE * (1 + (x * x) / (2 * RADIUS * RADIUS));
}

/** Converts a planar EPSG:2180 area to an approximate ground area. */
function groundArea(gridArea: number, easting: number): number {
  return gridArea / gridScale(easting) ** 2;
}

export function geometryBounds(geometries: readonly SpatialGeometry[]): Bounds | null {
  let result: Bounds | null = null;
  for (const geometry of geometries)
    for (const polygon of polygons(geometry))
      for (const [x, y] of polygon[0] ?? [])
        result = result
          ? [
              Math.min(result[0], x),
              Math.min(result[1], y),
              Math.max(result[2], x),
              Math.max(result[3], y),
            ]
          : [x, y, x, y];
  return result;
}

/** Indicative area in m²: holes subtracted, corrected for the projection scale. */
export function parcelArea(geometry: SpatialGeometry): number {
  const bounds = geometryBounds([geometry]);
  if (!bounds) return 0;
  const grid = polygons(geometry).reduce(
    (sum, [outer, ...holes]) =>
      sum + ringArea(outer) - holes.reduce((inner, hole) => inner + ringArea(hole), 0),
    0,
  );
  return groundArea(grid, (bounds[0] + bounds[2]) / 2);
}

export function rectangleArea(bounds: Bounds): number {
  return groundArea((bounds[2] - bounds[0]) * (bounds[3] - bounds[1]), (bounds[0] + bounds[2]) / 2);
}

export function sideMargins(
  geometries: readonly SpatialGeometry[],
  bounds: Bounds,
): SideMargins | null {
  const envelope = geometryBounds(geometries);
  return (
    envelope && {
      west: envelope[0] - bounds[0],
      south: envelope[1] - bounds[1],
      east: bounds[2] - envelope[2],
      north: bounds[3] - envelope[3],
    }
  );
}
