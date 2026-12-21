/**
 * The rules for what is shown on the map: zoom threshold, fog of war, discovery
 * range and viewport culling. The engine in the WebView runs these very
 * functions, so the unit tests cover what the user sees.
 */
import type { LatLng } from '../types/geo';
import type { RevealedCircle } from '../types/mapBridge';
import { sceneDistance, toScene, type ScenePoint } from './mapProjection';

/** Monuments are hidden until the user has zoomed in at least this far. */
export const POI_MIN_ZOOM = 14.2;

/** Land within this distance of a visited place turns into 3D. */
export const FOG_REVEAL_RADIUS_M = 80;

/** How close the player must be to discover a monument. */
export const DISCOVERY_RANGE_M = 50;

/** Whether monuments are shown at this zoom level. */
export function shouldShowDetailedPois(zoom: number): boolean {
  return zoom >= POI_MIN_ZOOM;
}

/**
 * How far inside the revealed area a point is, in metres. Negative values are
 * the distance to the nearest revealed land.
 */
export function revealDepth(point: LatLng, circles: readonly RevealedCircle[]): number {
  const position = toScene(point);
  let depth = -Infinity;
  for (const circle of circles) {
    depth = Math.max(depth, circle.radiusMeters - sceneDistance(position, toScene(circle)));
  }
  return depth;
}

/** True if the point lies on revealed land. */
export function isRevealed(point: LatLng, circles: readonly RevealedCircle[]): boolean {
  return revealDepth(point, circles) >= 0;
}

/** True if the player is close enough to discover something at `location`. */
export function isWithinDiscoveryRange(player: LatLng | null, location: LatLng): boolean {
  return !!player && sceneDistance(toScene(player), toScene(location)) <= DISCOVERY_RANGE_M;
}

/** `ink` is drawn on the parchment, `terrain` follows the 3D ground. */
export type TrailStyle = 'ink' | 'terrain';
/** `emblem` is a drawn flame, `campfire` a burning 3D fire. */
export type FirepitStyle = 'emblem' | 'campfire';
export type MonumentStyle = 'hidden' | 'question' | 'question_in_range' | 'landmark';

/** Trails are visible everywhere at every zoom level; only the style changes. */
export function trailStyle(revealed: boolean): TrailStyle {
  return revealed ? 'terrain' : 'ink';
}

/** Firepits are visible everywhere at every zoom level; only the style changes. */
export function firepitStyle(revealed: boolean): FirepitStyle {
  return revealed ? 'campfire' : 'emblem';
}

/** Decides how one monument is shown. */
export function monumentStyle(options: {
  zoom: number;
  discovered: boolean;
  inRange: boolean;
}): MonumentStyle {
  if (!shouldShowDetailedPois(options.zoom)) return 'hidden';
  if (options.discovered) return 'landmark';
  return options.inRange ? 'question_in_range' : 'question';
}

/** A convex polygon on the ground: what the camera sees. */
export type Viewport = readonly ScenePoint[];

/** A viewport shaped like a rotated rectangle around a point. */
export function rectViewport(center: ScenePoint, width: number, depth: number): Viewport {
  const [w, d] = [width / 2, depth / 2];
  return [
    { x: center.x - w, z: center.z - d },
    { x: center.x + w, z: center.z - d },
    { x: center.x + w, z: center.z + d },
    { x: center.x - w, z: center.z + d },
  ];
}

/** True if the point is inside the viewport or within `margin` metres of it. */
export function isInViewport(point: ScenePoint, viewport: Viewport, margin = 0): boolean {
  let winding = 0;
  for (let i = 0; i < viewport.length; i++) {
    const a = viewport[i]!;
    const b = viewport[(i + 1) % viewport.length]!;
    winding += a.x * b.z - b.x * a.z;
  }
  const sign = Math.sign(winding) || 1;
  for (let i = 0; i < viewport.length; i++) {
    const a = viewport[i]!;
    const b = viewport[(i + 1) % viewport.length]!;
    const length = Math.hypot(b.x - a.x, b.z - a.z);
    if (length === 0) continue;
    const inside = (sign * ((b.x - a.x) * (point.z - a.z) - (b.z - a.z) * (point.x - a.x))) / length;
    if (inside < -margin) return false;
  }
  return true;
}

/** Keeps the items that the camera can see, nearest to `focus` first if capped. */
export function cullToViewport<T extends ScenePoint>(
  items: readonly T[],
  viewport: Viewport,
  options: { margin?: number; limit?: number; focus?: ScenePoint } = {},
): T[] {
  const { margin = 0, limit = Infinity, focus } = options;
  const visible = items.filter((item) => isInViewport(item, viewport, margin));
  if (visible.length <= limit) return visible;
  if (focus) visible.sort((a, b) => sceneDistance(a, focus) - sceneDistance(b, focus));
  return visible.slice(0, limit);
}
