/**
 * Demo mode: shows every part of the app without going outdoors.
 *
 * The hook only simulates the phone's sensors. It produces a position, steps and
 * a weather type, and the rest of the app treats them like the real ones. All
 * game rules are therefore the same in a presentation as in the forest.
 */
import { useCallback, useEffect, useMemo, useRef, useState, type RefObject } from 'react';
import type { MapDatasets } from '../services/dataRepository';
import { START_POSITION } from '../store/progressState';
import type { GameStore } from '../store/useGameProgress';
import type { LatLng, Monument, PolygonRings, WeatherCategory } from '../types/geo';
import type { CameraState, PlayerState } from '../types/mapBridge';
import { haversineDistance, isPointInPolygons } from '../utils/coordinates';
import { findNextMonument, standBeside, STEP_LENGTH_M, walk, type StickVector, type WalkSpeed } from '../utils/demoMovement';
import { clampToAreas } from '../utils/exploration';

/** How often the joystick moves the player. The map smooths out the steps between. */
export const WALK_TICK_MS = 100;
/** A longer gap means that the app was paused, not that the player walked on. */
const MAX_TICK_S = 0.5;

/** Close enough to see land turn into 3D after a jump. */
const JUMP_ZOOM = 15.4;
/** Close enough to see the player and the question mark apart. */
const MONUMENT_ZOOM = 17;

interface DemoOptions {
  boundary: PolygonRings[];
  datasets: Pick<MapDatasets, 'monuments' | 'reserves' | 'lakes'>;
  discoveredMonumentIds: readonly string[];
  actions: Pick<GameStore['actions'], 'addSimulatedSteps' | 'resetProgress'>;
  /** The latest camera, for its direction and zoom. Null before the map has started. */
  camera: RefObject<CameraState | null>;
  /** Moves the camera; keeps the zoom when none is given. */
  focus: (location: LatLng, zoom?: number) => void;
}

export interface DemoMode {
  isActive: boolean;
  /** The simulated position; null while demo mode is off. */
  player: PlayerState | null;
  /**
   * False until the player has been moved. The starting point does not count as
   * a visited place, so a presentation can begin with an empty score.
   */
  hasMoved: boolean;
  speed: WalkSpeed;
  setSpeed: (speed: WalkSpeed) => void;
  /** Whether a tap on the map moves the player there. */
  isTapToTeleport: boolean;
  setIsTapToTeleport: (isOn: boolean) => void;
  /** Weather that replaces the forecast on the map; null shows the real weather. */
  weather: WeatherCategory | null;
  setWeather: (weather: WeatherCategory | null) => void;
  /** Starts demo mode where the player is shown right now. */
  turnOn: (from: PlayerState) => void;
  turnOff: () => void;
  /** Joystick input. The player walks until the stick is back at zero. */
  steer: (stick: StickVector) => void;
  /** Moves the player at once. Points outside Huddinge end up on its border. */
  teleport: (point: LatLng) => void;
  /** Goes to a monument that is left to discover, or returns null if there is none. */
  jumpNearMonument: () => Monument | null;
  /** Deletes all progress and goes back to the starting point. */
  reset: () => Promise<void>;
}

export function useDemoMode(options: DemoOptions): DemoMode {
  const { boundary, datasets, discoveredMonumentIds, actions, camera, focus } = options;
  const { monuments, reserves, lakes } = datasets;
  const [player, setPlayer] = useState<PlayerState | null>(null);
  const [hasMoved, setHasMoved] = useState(false);
  const [isWalking, setIsWalking] = useState(false);
  const [speed, setSpeed] = useState<WalkSpeed>('stroll');
  const [isTapToTeleport, setIsTapToTeleport] = useState(false);
  const [weather, setWeather] = useState<WeatherCategory | null>(null);
  const isActive = player !== null;

  /** Same as the state, but always up to date inside the walking timer. */
  const position = useRef<PlayerState | null>(null);
  const stick = useRef<StickVector>({ x: 0, y: 0 });
  /** Metres walked that do not add up to a whole step yet. */
  const strideRest = useRef(0);

  /** Huddinge and its reserves; one of them, Tornberget, is outside the border. */
  const playArea = useMemo(() => [...boundary, ...reserves.flatMap(({ polygons }) => polygons)], [boundary, reserves]);

  const place = useCallback((next: PlayerState | null) => {
    position.current = next;
    setPlayer(next);
  }, []);

  const turnOn = useCallback(
    (from: PlayerState) => {
      place({ ...clampToAreas(from, playArea), heading: from.heading });
      setHasMoved(false);
    },
    [place, playArea],
  );

  const turnOff = useCallback(() => {
    place(null);
    stick.current = { x: 0, y: 0 };
    setIsWalking(false);
    setWeather(null);
    setIsTapToTeleport(false);
  }, [place]);

  const steer = useCallback((next: StickVector) => {
    stick.current = next;
    setIsWalking(next.x !== 0 || next.y !== 0);
  }, []);

  useEffect(() => {
    if (!isActive || !isWalking) return;
    // The user may have panned away; the walk should be seen.
    if (position.current) focus(position.current);
    let last = Date.now();
    const timer = setInterval(() => {
      const now = Date.now();
      const seconds = Math.min(MAX_TICK_S, (now - last) / 1000);
      last = now;
      const from = position.current;
      if (!from) return;
      const wanted = walk(from, stick.current, { speed, seconds, bearing: camera.current?.bearing ?? 0 });
      // Along the border the player slides instead of stopping.
      const next = { ...clampToAreas(wanted, playArea), heading: wanted.heading };
      place(next);
      setHasMoved(true);

      strideRest.current += haversineDistance(from, next);
      const steps = Math.floor(strideRest.current / STEP_LENGTH_M);
      if (steps === 0) return;
      strideRest.current -= steps * STEP_LENGTH_M;
      actions.addSimulatedSteps(steps);
    }, WALK_TICK_MS);
    return () => clearInterval(timer);
  }, [isActive, isWalking, speed, camera, focus, place, playArea, actions]);

  const jumpTo = useCallback(
    (next: PlayerState, minZoom: number) => {
      place(next);
      setHasMoved(true);
      focus(next, Math.max(camera.current?.zoom ?? 0, minZoom));
    },
    [camera, focus, place],
  );

  const teleport = useCallback(
    (point: LatLng) => {
      const heading = position.current?.heading ?? null;
      jumpTo({ ...clampToAreas(point, playArea), heading }, JUMP_ZOOM);
    },
    [jumpTo, playArea],
  );

  const jumpNearMonument = useCallback(() => {
    const monument = findNextMonument(monuments, discoveredMonumentIds, position.current ?? START_POSITION);
    if (!monument) return null;
    const isWalkable = (point: LatLng) =>
      isPointInPolygons(point, playArea) && !lakes.some(({ polygons }) => isPointInPolygons(point, polygons));
    jumpTo(standBeside(monument.location, camera.current?.bearing ?? 0, isWalkable), MONUMENT_ZOOM);
    return monument;
  }, [monuments, lakes, discoveredMonumentIds, camera, jumpTo, playArea]);

  const reset = useCallback(async () => {
    steer({ x: 0, y: 0 });
    strideRest.current = 0;
    place({ ...START_POSITION, heading: null });
    setHasMoved(false);
    setWeather(null);
    focus(START_POSITION, JUMP_ZOOM);
    await actions.resetProgress();
  }, [actions, focus, place, steer]);

  return {
    isActive, player, hasMoved, speed, setSpeed, isTapToTeleport, setIsTapToTeleport, weather, setWeather,
    turnOn, turnOff, steer, teleport, jumpNearMonument, reset,
  };
}
