/**
 * The movement rules of demo mode, as pure functions: walking with the joystick
 * and finding a monument to stand next to. State and timers are in `useDemoMode`.
 */
import type { LatLng, Monument } from '../types/geo';
import type { PlayerState } from '../types/mapBridge';
import { fromScene, normalizeBearing, sceneDistance, toScene } from './mapProjection';
import { isWithinDiscoveryRange } from './mapVisibility';

/** Joystick position: x to the right, y upwards. The length is 0 to 1. */
export interface StickVector {
  x: number;
  y: number;
}

export type WalkSpeed = 'stroll' | 'fast';

/** Metres per second with the joystick fully out. */
export const WALK_SPEED_MPS: Record<WalkSpeed, number> = { stroll: 1.5, fast: 8 };

/** Length of a step, which turns simulated metres into simulated steps. */
export const STEP_LENGTH_M = 0.75;

/** Well inside the 50 m discovery range, but not on top of the monument. */
export const MONUMENT_DISTANCE_M = 22;

const toRad = (degrees: number): number => (degrees * Math.PI) / 180;

/** The point this many metres away in a compass direction. */
export function pointInDirection(from: LatLng, heading: number, meters: number): LatLng {
  const { x, z } = toScene(from);
  return fromScene({ x: x + Math.sin(toRad(heading)) * meters, z: z - Math.cos(toRad(heading)) * meters });
}

interface WalkOptions {
  speed: WalkSpeed;
  seconds: number;
  /** Compass direction that is up on the screen, so that up on the stick is up on the map. */
  bearing: number;
}

/** Where the joystick takes the player in a short time. Does not know about borders. */
export function walk(from: LatLng, stick: StickVector, { speed, seconds, bearing }: WalkOptions): PlayerState {
  const heading = normalizeBearing(bearing + (Math.atan2(stick.x, stick.y) * 180) / Math.PI);
  const meters = WALK_SPEED_MPS[speed] * Math.min(1, Math.hypot(stick.x, stick.y)) * seconds;
  return { ...pointInDirection(from, heading, meters), heading };
}

/**
 * The nearest undiscovered monument to jump to. Monuments already within reach
 * are only chosen if there are no others, so that each press leads somewhere new.
 */
export function findNextMonument<T extends Pick<Monument, 'id' | 'location'>>(
  monuments: readonly T[],
  discoveredIds: readonly string[],
  player: LatLng,
): T | null {
  const discovered = new Set(discoveredIds);
  const origin = toScene(player);
  const byDistance = monuments
    .filter(({ id }) => !discovered.has(id))
    .map((monument) => ({ monument, distance: sceneDistance(origin, toScene(monument.location)) }))
    .sort((a, b) => a.distance - b.distance);
  const next = byDistance.find(({ monument }) => !isWithinDiscoveryRange(player, monument.location)) ?? byDistance[0];
  return next?.monument ?? null;
}

/**
 * A place next to a monument, facing it. It is to the left of the monument on the
 * screen if possible, so that the figure does not cover the question mark.
 */
export function standBeside(monument: LatLng, bearing: number, isWalkable: (point: LatLng) => boolean): PlayerState {
  const left = normalizeBearing(bearing - 90);
  // Left, right, then the directions in between.
  const directions = [0, 180, 30, -30, 150, -150, 60, -60, 120, -120, 90, -90].map((turn) => left + turn);
  const direction =
    directions.find((candidate) => isWalkable(pointInDirection(monument, candidate, MONUMENT_DISTANCE_M))) ?? left;
  return {
    ...pointInDirection(monument, direction, MONUMENT_DISTANCE_M),
    heading: normalizeBearing(direction + 180),
  };
}
