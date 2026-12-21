/**
 * How much of Huddinge has been explored.
 *
 * The map sheet is divided into a fixed grid of 100 m cells. A cell is explored
 * when its centre is within the fog radius of a place where the player has been.
 * The percentage for an area is its explored cells divided by all its cells, so
 * the same rule works for the municipality and for each nature reserve.
 */
import type { LatLng, PolygonRings, Position } from '../types/geo';
import type { RevealedCircle } from '../types/mapBridge';
import { isPointInPolygon, positionToLatLng } from './coordinates';
import { fromScene, positionToScene, sceneDistance, toScene, WORLD_RECT, type ScenePoint } from './mapProjection';
import { FOG_REVEAL_RADIUS_M } from './mapVisibility';

/** Side of a grid cell in metres. */
export const CELL_M = 100;

/** A new place is saved when it is at least this far from all earlier ones. */
export const MIN_CIRCLE_SPACING_M = 25;

/** How far outside the border the player may walk and still be on the real map. */
export const BORDER_MARGIN_M = 500;

const COLUMNS = Math.ceil((WORLD_RECT.maxX - WORLD_RECT.minX) / CELL_M);
const ROWS = Math.ceil((WORLD_RECT.maxZ - WORLD_RECT.minZ) / CELL_M);

const cellX = (column: number): number => WORLD_RECT.minX + (column + 0.5) * CELL_M;
const cellZ = (row: number): number => WORLD_RECT.minZ + (row + 0.5) * CELL_M;

/** Cells are identified by one number, counted row by row from the north-west. */
export type CellId = number;

const cellCache = new WeakMap<PolygonRings[], ReadonlySet<CellId>>();

/**
 * All cells whose centre lies inside the area. Works row by row: the borders
 * that cross the row are sorted, and every second gap between them is inside.
 */
export function cellsOf(polygons: PolygonRings[]): ReadonlySet<CellId> {
  const cached = cellCache.get(polygons);
  if (cached) return cached;
  const cells = new Set<CellId>();
  for (const polygon of polygons) {
    const rings = polygon.map((ring) => ring.map(positionToScene));
    for (let row = 0; row < ROWS; row++) {
      const crossings = rings.flatMap((ring) => crossingsAt(ring, cellZ(row))).sort((a, b) => a - b);
      for (let i = 0; i + 1 < crossings.length; i += 2) {
        const toColumn = (x: number) => Math.ceil((x - WORLD_RECT.minX) / CELL_M - 0.5);
        const end = Math.min(COLUMNS, toColumn(crossings[i + 1]!));
        for (let column = Math.max(0, toColumn(crossings[i]!)); column < end; column++) {
          cells.add(row * COLUMNS + column);
        }
      }
    }
  }
  cellCache.set(polygons, cells);
  return cells;
}

/** Where the edges of a ring cross a west-east line. */
function crossingsAt(ring: ScenePoint[], z: number): number[] {
  const crossings: number[] = [];
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [a, b] = [ring[i]!, ring[j]!];
    if (a.z > z !== b.z > z) crossings.push(a.x + ((b.x - a.x) * (z - a.z)) / (b.z - a.z));
  }
  return crossings;
}

/** Cells that are explored by standing at one place. */
function cellsAround(place: Position): CellId[] {
  const center = positionToScene(place);
  const column = Math.floor((center.x - WORLD_RECT.minX) / CELL_M);
  const row = Math.floor((center.z - WORLD_RECT.minZ) / CELL_M);
  const cells: CellId[] = [];
  for (let r = Math.max(0, row - 1); r <= Math.min(ROWS - 1, row + 1); r++) {
    for (let c = Math.max(0, column - 1); c <= Math.min(COLUMNS - 1, column + 1); c++) {
      if (sceneDistance(center, { x: cellX(c), z: cellZ(r) }) <= FOG_REVEAL_RADIUS_M) cells.push(r * COLUMNS + c);
    }
  }
  return cells;
}

const exploredCache = new WeakMap<readonly Position[], ReadonlySet<CellId>>();

/** All cells explored by a list of visited places. The list must not be mutated. */
export function exploredCells(places: readonly Position[]): ReadonlySet<CellId> {
  let cells = exploredCache.get(places);
  if (!cells) {
    cells = new Set(places.flatMap(cellsAround));
    exploredCache.set(places, cells);
  }
  return cells;
}

/** Number of explored cells inside an area. */
export function countExplored(polygons: PolygonRings[], places: readonly Position[]): number {
  const area = cellsOf(polygons);
  let count = 0;
  for (const cell of exploredCells(places)) if (area.has(cell)) count++;
  return count;
}

/** Explored share of an area, from 0 to 1. */
export function explorationShare(polygons: PolygonRings[], places: readonly Position[]): number {
  const total = cellsOf(polygons).size;
  return total === 0 ? 0 : countExplored(polygons, places) / total;
}

/**
 * True if the place is far enough from all earlier ones to be worth saving.
 * This keeps the save small however often the same path is walked.
 */
export function isNewPlace(point: LatLng, places: readonly Position[]): boolean {
  const position = toScene(point);
  return places.every((place) => sceneDistance(position, positionToScene(place)) >= MIN_CIRCLE_SPACING_M);
}

/** The visited places as circles of revealed land for the map. */
export function toCircles(places: readonly Position[]): RevealedCircle[] {
  return places.map((place) => ({ ...positionToLatLng(place), radiusMeters: FOG_REVEAL_RADIUS_M }));
}

/** True if the point is inside the area or at most `margin` metres outside it. */
export function isNearArea(point: LatLng, polygons: PolygonRings[], margin: number): boolean {
  const { x, z } = toScene(point);
  for (const polygon of polygons) {
    let inside = false;
    for (const ring of polygon) {
      const points = ring.map(positionToScene);
      for (const crossing of crossingsAt(points, z)) if (crossing > x) inside = !inside;
      for (let i = 0, j = points.length - 1; i < points.length; j = i++) {
        if (sceneDistance({ x, z }, closestOnSegment({ x, z }, points[j]!, points[i]!)) <= margin) return true;
      }
    }
    if (inside) return true;
  }
  return false;
}

function closestOnSegment(point: ScenePoint, a: ScenePoint, b: ScenePoint): ScenePoint {
  const [dx, dz] = [b.x - a.x, b.z - a.z];
  const lengthSquared = dx * dx + dz * dz;
  const t = lengthSquared && Math.min(1, Math.max(0, ((point.x - a.x) * dx + (point.z - a.z) * dz) / lengthSquared));
  return { x: a.x + t * dx, z: a.z + t * dz };
}

/** The point itself if it is inside one of the areas, otherwise the nearest point on their edges. */
export function clampToAreas(point: LatLng, polygons: readonly PolygonRings[]): LatLng {
  if (polygons.some((polygon) => isPointInPolygon(point, polygon))) return point;
  const outside = toScene(point);
  let nearest = outside;
  let shortest = Infinity;
  for (const ring of polygons.flat()) {
    const points = ring.map(positionToScene);
    for (let i = 0, j = points.length - 1; i < points.length; j = i++) {
      const candidate = closestOnSegment(outside, points[j]!, points[i]!);
      const distance = sceneDistance(outside, candidate);
      if (distance < shortest) [shortest, nearest] = [distance, candidate];
    }
  }
  return fromScene(nearest);
}

/**
 * True where the real position is used: in Huddinge, close to its border, or in
 * one of its reserves. Tornberget is a Huddinge reserve outside the border.
 */
export function isInPlayArea(
  point: LatLng,
  boundary: PolygonRings[],
  reserves: readonly { polygons: PolygonRings[] }[],
): boolean {
  return (
    isNearArea(point, boundary, BORDER_MARGIN_M) ||
    reserves.some(({ polygons }) => isNearArea(point, polygons, 0))
  );
}
