/**
 * Pure coordinate math: distances, containment, projection and simplification.
 * No React Native imports, so everything here is unit-testable in plain Node.
 */
import type { BBox, LatLng, PolygonRings, Position, Ring } from '../types/geo';

const EARTH_RADIUS_M = 6_371_008.8;
const toRad = (deg: number): number => (deg * Math.PI) / 180;
const toDeg = (rad: number): number => (rad * 180) / Math.PI;

/** Great-circle distance in metres (Haversine). */
export function haversineDistance(a: LatLng, b: LatLng): number {
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * EARTH_RADIUS_M * Math.asin(Math.min(1, Math.sqrt(h)));
}

/** Length of a polyline in metres. */
export function polylineLength(line: Position[]): number {
  let total = 0;
  for (let i = 1; i < line.length; i++) {
    total += haversineDistance(positionToLatLng(line[i - 1]!), positionToLatLng(line[i]!));
  }
  return total;
}

export function positionToLatLng([lng, lat]: Position): LatLng {
  return { lat, lng };
}

/** True if the point lies inside the box (edges included). */
export function isInBBox({ lat, lng }: LatLng, box: BBox): boolean {
  return lat >= box.south && lat <= box.north && lng >= box.west && lng <= box.east;
}

/** Bounding box of a set of positions, or null when it is empty. */
export function bboxOf(positions: Position[]): BBox | null {
  if (positions.length === 0) return null;
  const box: BBox = { west: Infinity, south: Infinity, east: -Infinity, north: -Infinity };
  for (const [lng, lat] of positions) {
    box.west = Math.min(box.west, lng);
    box.east = Math.max(box.east, lng);
    box.south = Math.min(box.south, lat);
    box.north = Math.max(box.north, lat);
  }
  return box;
}

/** True if the two boxes overlap or touch. */
export function bboxIntersects(a: BBox, b: BBox): boolean {
  return a.west <= b.east && a.east >= b.west && a.south <= b.north && a.north >= b.south;
}

/** Ray-casting test against a single ring. */
function isInRing({ lat, lng }: LatLng, ring: Ring): boolean {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i]!;
    const [xj, yj] = ring[j]!;
    if (yi > lat !== yj > lat && lng < ((xj - xi) * (lat - yi)) / (yj - yi) + xi) {
      inside = !inside;
    }
  }
  return inside;
}

/** Point-in-polygon that respects holes. */
export function isPointInPolygon(point: LatLng, [outer, ...holes]: PolygonRings): boolean {
  return !!outer && isInRing(point, outer) && !holes.some((hole) => isInRing(point, hole));
}

/** Point-in-multipolygon. */
export function isPointInPolygons(point: LatLng, polygons: PolygonRings[]): boolean {
  return polygons.some((polygon) => isPointInPolygon(point, polygon));
}

/** Projects to local metres around `origin`; accurate at municipality scale. */
function toLocalMeters([lng, lat]: Position, origin: Position): [x: number, y: number] {
  return [
    toRad(lng - origin[0]) * EARTH_RADIUS_M * Math.cos(toRad(origin[1])),
    toRad(lat - origin[1]) * EARTH_RADIUS_M,
  ];
}

/** Signed area (m²) and centroid of a ring. */
function ringMoments(ring: Ring): { area: number; centroid: Position } {
  const origin = ring[0]!;
  const points = ring.map((p) => toLocalMeters(p, origin));
  let area = 0;
  let cx = 0;
  let cy = 0;
  for (let i = 0, j = points.length - 1; i < points.length; j = i++) {
    const [x0, y0] = points[j]!;
    const [x1, y1] = points[i]!;
    const cross = x0 * y1 - x1 * y0;
    area += cross / 2;
    cx += (x0 + x1) * cross;
    cy += (y0 + y1) * cross;
  }
  if (area === 0) return { area, centroid: origin };
  const x = cx / (6 * area);
  const y = cy / (6 * area);
  return {
    area,
    centroid: [
      origin[0] + toDeg(x / (EARTH_RADIUS_M * Math.cos(toRad(origin[1])))),
      origin[1] + toDeg(y / EARTH_RADIUS_M),
    ],
  };
}

/** Polygon area in hectares, holes subtracted. */
export function polygonAreaHa([outer, ...holes]: PolygonRings): number {
  if (!outer || outer.length < 3) return 0;
  const holeArea = holes.reduce((sum, hole) => sum + Math.abs(ringMoments(hole).area), 0);
  return (Math.abs(ringMoments(outer).area) - holeArea) / 10_000;
}

/**
 * A point guaranteed to be inside the largest polygon, for labels and jumps.
 * Uses the centroid when possible; for concave shapes it falls back to the
 * middle of the widest stretch at the centroid's latitude.
 */
export function labelPoint(polygons: PolygonRings[]): LatLng | null {
  const largest = [...polygons].sort((a, b) => polygonAreaHa(b) - polygonAreaHa(a))[0];
  if (!largest?.[0]?.length) return null;
  const centroid = positionToLatLng(ringMoments(largest[0]).centroid);
  if (isPointInPolygon(centroid, largest)) return centroid;

  const crossings: number[] = [];
  for (const ring of largest) {
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
      const [xi, yi] = ring[i]!;
      const [xj, yj] = ring[j]!;
      if (yi > centroid.lat !== yj > centroid.lat) {
        crossings.push(((xj - xi) * (centroid.lat - yi)) / (yj - yi) + xi);
      }
    }
  }
  crossings.sort((a, b) => a - b);
  let best = { width: -1, lng: centroid.lng };
  for (let i = 0; i + 1 < crossings.length; i += 2) {
    const width = crossings[i + 1]! - crossings[i]!;
    if (width > best.width) best = { width, lng: (crossings[i]! + crossings[i + 1]!) / 2 };
  }
  return { lat: centroid.lat, lng: best.lng };
}

// SWEREF99 TM (EPSG:3006): transverse Mercator on the GRS 80 ellipsoid.
const GRS80_A = 6_378_137;
const GRS80_F = 1 / 298.257222101;
const TM_K0 = 0.9996;
const TM_LNG0 = 15;
const TM_FALSE_EASTING = 500_000;

/**
 * Converts SWEREF99 TM (easting, northing in metres) to WGS84 `[lng, lat]`
 * with Lantmäteriet's Gauss conformal formulas. SWEREF99 and WGS84 differ by
 * less than a metre, which is well below what the map can show.
 */
export function sweref99tmToWgs84(easting: number, northing: number): Position {
  const e2 = GRS80_F * (2 - GRS80_F);
  const n = GRS80_F / (2 - GRS80_F);
  const aRoof = (GRS80_A / (1 + n)) * (1 + n ** 2 / 4 + n ** 4 / 64);
  const d1 = n / 2 - (2 * n ** 2) / 3 + (37 * n ** 3) / 96 - n ** 4 / 360;
  const d2 = n ** 2 / 48 + n ** 3 / 15 - (437 * n ** 4) / 1440;
  const d3 = (17 * n ** 3) / 480 - (37 * n ** 4) / 840;
  const d4 = (4397 * n ** 4) / 161280;

  const xi = northing / (TM_K0 * aRoof);
  const eta = (easting - TM_FALSE_EASTING) / (TM_K0 * aRoof);
  let xiPrim = xi;
  let etaPrim = eta;
  [d1, d2, d3, d4].forEach((d, i) => {
    const k = 2 * (i + 1);
    xiPrim -= d * Math.sin(k * xi) * Math.cosh(k * eta);
    etaPrim -= d * Math.cos(k * xi) * Math.sinh(k * eta);
  });

  const phiStar = Math.asin(Math.sin(xiPrim) / Math.cosh(etaPrim));
  const deltaLng = Math.atan(Math.sinh(etaPrim) / Math.cos(xiPrim));
  const s2 = Math.sin(phiStar) ** 2;
  const aStar = e2 + e2 ** 2 + e2 ** 3 + e2 ** 4;
  const bStar = -(7 * e2 ** 2 + 17 * e2 ** 3 + 30 * e2 ** 4) / 6;
  const cStar = (224 * e2 ** 3 + 889 * e2 ** 4) / 120;
  const dStar = -(4279 * e2 ** 4) / 1260;
  const lat =
    phiStar +
    Math.sin(phiStar) * Math.cos(phiStar) * (aStar + bStar * s2 + cStar * s2 ** 2 + dStar * s2 ** 3);
  return [TM_LNG0 + toDeg(deltaLng), toDeg(lat)];
}

/**
 * Douglas-Peucker simplification with a tolerance in metres. End points are
 * always kept, so closed rings stay closed.
 */
export function simplifyLine(line: Position[], toleranceMeters: number): Position[] {
  if (line.length <= 2) return line;
  const origin = line[0]!;
  const points = line.map((p) => toLocalMeters(p, origin));
  const keep = new Set<number>([0, line.length - 1]);
  const stack: [number, number][] = [[0, line.length - 1]];

  while (stack.length > 0) {
    const [first, last] = stack.pop()!;
    const [x1, y1] = points[first]!;
    const [x2, y2] = points[last]!;
    const lengthSquared = (x2 - x1) ** 2 + (y2 - y1) ** 2;
    let maxDistance = toleranceMeters;
    let split = -1;
    for (let i = first + 1; i < last; i++) {
      const [x, y] = points[i]!;
      const t = lengthSquared
        ? Math.max(0, Math.min(1, ((x - x1) * (x2 - x1) + (y - y1) * (y2 - y1)) / lengthSquared))
        : 0;
      const distance = Math.hypot(x - x1 - t * (x2 - x1), y - y1 - t * (y2 - y1));
      if (distance > maxDistance) {
        maxDistance = distance;
        split = i;
      }
    }
    if (split !== -1) {
      keep.add(split);
      stack.push([first, split], [split, last]);
    }
  }
  return line.filter((_, i) => keep.has(i));
}

/** Rounds to 5 decimals (about 1 m), which keeps cached JSON small. */
export function roundPosition([lng, lat]: Position): Position {
  return [Math.round(lng * 1e5) / 1e5, Math.round(lat * 1e5) / 1e5];
}
