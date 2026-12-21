/**
 * Converts between WGS84 and the 3D scene, and between zoom levels and camera
 * distance. Used by both React Native and the map engine in the WebView.
 *
 * Scene coordinates are metres from Huddinge's centre: x points east, z points
 * south and y points up, which is a right-handed system with north away from
 * the viewer. The projection is equirectangular; across the 24 km wide map the
 * error compared with great-circle distances is below 0.2 %.
 */
import { HUDDINGE_BBOX, HUDDINGE_CENTER } from '../constants/huddinge';
import type { LatLng, Position } from '../types/geo';

/** A point on the ground in scene metres. */
export interface ScenePoint {
  /** Metres east of the centre. */
  x: number;
  /** Metres south of the centre. */
  z: number;
}

/** An axis-aligned rectangle in scene metres. */
export interface SceneRect {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
}

const METERS_PER_DEGREE_LAT = (6_371_008.8 * Math.PI) / 180;
const METERS_PER_DEGREE_LNG = METERS_PER_DEGREE_LAT * Math.cos((HUDDINGE_CENTER.lat * Math.PI) / 180);

export function toScene({ lat, lng }: LatLng): ScenePoint {
  return {
    x: (lng - HUDDINGE_CENTER.lng) * METERS_PER_DEGREE_LNG,
    z: (HUDDINGE_CENTER.lat - lat) * METERS_PER_DEGREE_LAT,
  };
}

/** Same as `toScene`, for GeoJSON-ordered `[lng, lat]`. */
export function positionToScene([lng, lat]: Position): ScenePoint {
  return toScene({ lat, lng });
}

export function fromScene({ x, z }: ScenePoint): LatLng {
  return {
    lat: HUDDINGE_CENTER.lat - z / METERS_PER_DEGREE_LAT,
    lng: HUDDINGE_CENTER.lng + x / METERS_PER_DEGREE_LNG,
  };
}

export function sceneDistance(a: ScenePoint, b: ScenePoint): number {
  return Math.hypot(a.x - b.x, a.z - b.z);
}

const northWest = toScene({ lat: HUDDINGE_BBOX.north, lng: HUDDINGE_BBOX.west });
const southEast = toScene({ lat: HUDDINGE_BBOX.south, lng: HUDDINGE_BBOX.east });

/** The sheet of parchment that the map is drawn on. */
export const WORLD_RECT: SceneRect = {
  minX: northWest.x,
  maxX: southEast.x,
  minZ: northWest.z,
  maxZ: southEast.z,
};

/** Keeps a point on the map sheet, so that the user cannot pan away from it. */
export function clampToWorld({ x, z }: ScenePoint, rect: SceneRect = WORLD_RECT): ScenePoint {
  return {
    x: Math.min(rect.maxX, Math.max(rect.minX, x)),
    z: Math.min(rect.maxZ, Math.max(rect.minZ, z)),
  };
}

/** The whole municipality fits on a phone screen. */
export const MIN_ZOOM = 9.9;
/** Close enough to see a single campfire. */
export const MAX_ZOOM = 18.5;

/** Camera distance in metres at zoom 0. Each zoom level halves the distance. */
const ZOOM_0_DISTANCE = 40_000_000;

export function clampZoom(zoom: number): number {
  return Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, zoom));
}

/** Distance in metres from the camera to the point it looks at. */
export function zoomToDistance(zoom: number): number {
  return ZOOM_0_DISTANCE / 2 ** zoom;
}

export function distanceToZoom(distance: number): number {
  return Math.log2(ZOOM_0_DISTANCE / distance);
}

/** Normalizes an angle to 0-360 degrees. */
export function normalizeBearing(degrees: number): number {
  return ((degrees % 360) + 360) % 360;
}
