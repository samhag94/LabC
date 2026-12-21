import AsyncStorage from '@react-native-async-storage/async-storage';
import { act, renderHook } from '@testing-library/react-native';
import { HUDDINGE_SPOTS } from '../constants/huddinge';
import { useDemoMode, WALK_TICK_MS } from '../hooks/useDemoMode';
import { getBundledMapDatasets, getMunicipalityBoundary } from '../services/dataRepository';
import { START_POSITION } from '../store/progressState';
import { PROGRESS_KEY, useGameProgress } from '../store/useGameProgress';
import type { LatLng } from '../types/geo';
import type { CameraState } from '../types/mapBridge';
import { haversineDistance, isPointInPolygons } from '../utils/coordinates';
import { findNextMonument, MONUMENT_DISTANCE_M, standBeside, walk } from '../utils/demoMovement';
import { clampToAreas } from '../utils/exploration';
import { isWithinDiscoveryRange, POI_MIN_ZOOM } from '../utils/mapVisibility';

const boundary = getMunicipalityBoundary();
const datasets = getBundledMapDatasets();
const from = { ...START_POSITION, heading: null };
const STOCKHOLM: LatLng = { lat: 59.3293, lng: 18.0686 };

describe('walk', () => {
  const options = { speed: 'stroll', seconds: 10, bearing: 0 } as const;

  it.each([
    ['up', { x: 0, y: 1 }, 0],
    ['right', { x: 1, y: 0 }, 90],
    ['down', { x: 0, y: -1 }, 180],
    ['left', { x: -1, y: 0 }, 270],
  ])('turns %s on the stick into the right compass direction', (_, stick, heading) => {
    const next = walk(from, stick, options);
    expect(next.heading).toBeCloseTo(heading);
    expect(haversineDistance(from, next)).toBeCloseTo(15, 0);
    expect(Math.sign(Math.round((next.lat - from.lat) * 1e7))).toBe(stick.y);
    expect(Math.sign(Math.round((next.lng - from.lng) * 1e7))).toBe(stick.x);
  });

  it('follows the screen when the map is turned', () => {
    expect(walk(from, { x: 0, y: 1 }, { ...options, bearing: 90 }).heading).toBeCloseTo(90);
    expect(walk(from, { x: -1, y: 0 }, { ...options, bearing: 30 }).heading).toBeCloseTo(300);
  });

  it('goes faster in fast mode and slower with the stick half way out', () => {
    const distance = (y: number, speed: 'stroll' | 'fast') =>
      haversineDistance(from, walk(from, { x: 0, y }, { ...options, speed }));
    expect(distance(1, 'fast')).toBeCloseTo(80, 0);
    expect(distance(0.5, 'fast')).toBeCloseTo(40, 0);
    // A stick that is pulled too far does not give extra speed.
    expect(distance(3, 'fast')).toBeCloseTo(80, 0);
  });
});

describe('clampToAreas', () => {
  it('keeps points inside and moves others to the nearest edge', () => {
    expect(clampToAreas(START_POSITION, boundary)).toBe(START_POSITION);
    const edge = clampToAreas(STOCKHOLM, boundary);
    const nearestCorner = Math.min(
      ...boundary[0]![0]!.map(([lng, lat]) => haversineDistance(STOCKHOLM, { lat, lng })),
    );
    expect(haversineDistance(STOCKHOLM, edge)).toBeLessThanOrEqual(nearestCorner * 1.003);
    expect(haversineDistance(STOCKHOLM, edge)).toBeGreaterThan(1000);
  });

  it('has room for every quick jump', () => {
    for (const { location } of HUDDINGE_SPOTS) expect(clampToAreas(location, boundary)).toBe(location);
  });
});

describe('standing beside a monument', () => {
  it('is always 22 m away, which is within reach, for every monument in Huddinge', () => {
    const isWalkable = (point: LatLng) => isPointInPolygons(point, boundary);
    for (const { location } of datasets.monuments) {
      const spot = standBeside(location, 0, isWalkable);
      expect(Math.abs(haversineDistance(spot, location) - MONUMENT_DISTANCE_M)).toBeLessThan(0.2);
      expect(isWithinDiscoveryRange(spot, location)).toBe(true);
    }
  });

  it('is to the left of it on the screen, facing it, unless that is water', () => {
    expect(standBeside(START_POSITION, 0, () => true)).toMatchObject({ heading: 90 });
    expect(standBeside(START_POSITION, 90, () => true)).toMatchObject({ heading: 180 });
    const isEast = (point: LatLng) => point.lng > START_POSITION.lng;
    expect(standBeside(START_POSITION, 0, isEast).heading).toBeCloseTo(270);
  });

  it('chooses the nearest one that is undiscovered and out of reach', () => {
    const at = (id: string, meters: number) => ({ id, location: { lat: from.lat + meters / 111_195, lng: from.lng } });
    const monuments = [at('far', 900), at('here', 20), at('found', 100), at('next', 300)];
    expect(findNextMonument(monuments, ['found'], from)?.id).toBe('next');
    expect(findNextMonument(monuments, ['found', 'next', 'far'], from)?.id).toBe('here');
    expect(findNextMonument(monuments, ['found', 'next', 'far', 'here'], from)).toBeNull();
  });
});

describe('useDemoMode', () => {
  const focus = jest.fn();
  const camera: { current: CameraState | null } = { current: null };

  /** The hook together with the real game, like in the app. */
  async function start() {
    const { result } = await renderHook(() => {
      const game = useGameProgress(boundary);
      const demo = useDemoMode({
        boundary, datasets, camera, focus,
        discoveredMonumentIds: game.discoveredMonumentIds,
        actions: game.actions,
      });
      return { demo, game };
    });
    await act(async () => {});
    expect(result.current.game.isLoaded).toBe(true);
    await act(async () => result.current.demo.turnOn(from));
    return result;
  }
  const wait = (ms: number) => act(async () => jest.advanceTimersByTime(ms));

  beforeEach(async () => {
    await AsyncStorage.clear();
    jest.clearAllMocks();
    camera.current = null;
    jest.useFakeTimers();
  });
  afterEach(() => jest.useRealTimers());

  it('takes over where the player is, and lets go of everything when turned off', async () => {
    const result = await start();
    expect(result.current.demo).toMatchObject({ isActive: true, player: from, hasMoved: false });
    await act(async () => {
      result.current.demo.setWeather('snow');
      result.current.demo.setIsTapToTeleport(true);
      result.current.demo.steer({ x: 0, y: 1 });
    });
    await act(async () => result.current.demo.turnOff());
    await wait(1000);
    expect(result.current.demo).toMatchObject({ isActive: false, player: null, weather: null, isTapToTeleport: false });
    expect(result.current.game.progress.steps.total).toBe(0);
  });

  it('walks while the stick is out, with one step for every 0.75 m', async () => {
    const result = await start();
    await act(async () => result.current.demo.steer({ x: 1, y: 0 }));
    // The camera comes back to the player when the walk begins.
    expect(focus).toHaveBeenCalledWith(from);
    await wait(10_000);
    const player = result.current.demo.player!;
    expect(haversineDistance(from, player)).toBeCloseTo(15, 0);
    expect(player.heading).toBeCloseTo(90);
    expect(result.current.demo.hasMoved).toBe(true);
    expect(result.current.game.progress.steps.total).toBeGreaterThanOrEqual(19);
    expect(result.current.game.progress.steps.total).toBeLessThanOrEqual(20);

    await act(async () => result.current.demo.steer({ x: 0, y: 0 }));
    await wait(1000);
    expect(result.current.demo.player).toBe(player);
  });

  it('can change speed in the middle of a walk', async () => {
    const result = await start();
    await act(async () => result.current.demo.steer({ x: 0, y: 1 }));
    await act(async () => result.current.demo.setSpeed('fast'));
    await wait(5000);
    expect(haversineDistance(from, result.current.demo.player!)).toBeCloseTo(40, 0);
  });

  it('does not run away after the app has been paused', async () => {
    const result = await start();
    await act(async () => result.current.demo.setSpeed('fast'));
    await act(async () => result.current.demo.steer({ x: 0, y: 1 }));
    jest.setSystemTime(Date.now() + 60_000);
    await wait(WALK_TICK_MS);
    expect(haversineDistance(from, result.current.demo.player!)).toBeLessThan(5);
  });

  it('never leaves Huddinge, whether by foot or by tapping', async () => {
    const result = await start();
    await act(async () => result.current.demo.teleport(STOCKHOLM));
    const edge = result.current.demo.player!;
    expect(haversineDistance(edge, clampToAreas(STOCKHOLM, boundary))).toBeLessThan(1);
    await act(async () => result.current.demo.setSpeed('fast'));
    await act(async () => result.current.demo.steer({ x: 0, y: 1 }));
    await wait(5000);
    const pushed = result.current.demo.player!;
    expect(haversineDistance(pushed, clampToAreas(pushed, boundary))).toBeLessThan(1);
  });

  it('teleports close enough to see the land, but keeps a closer zoom', async () => {
    const result = await start();
    const { location } = HUDDINGE_SPOTS.find(({ id }) => id === 'paradiset')!;
    camera.current = { zoom: 11, bearing: 0 } as CameraState;
    await act(async () => result.current.demo.teleport(location));
    expect(result.current.demo.player).toMatchObject(location);
    expect(focus.mock.lastCall![1]).toBeGreaterThan(POI_MIN_ZOOM);
    camera.current = { zoom: 17.5, bearing: 0 } as CameraState;
    await act(async () => result.current.demo.teleport(START_POSITION));
    expect(focus).toHaveBeenLastCalledWith(expect.objectContaining(START_POSITION), 17.5);
  });

  it('jumps to a new undiscovered monument each time, ready to discover', async () => {
    const result = await start();
    const seen = new Set<string>();
    for (let i = 0; i < 5; i++) {
      let id = '';
      await act(async () => {
        id = result.current.demo.jumpNearMonument()!.id;
      });
      const monument = datasets.monuments.find((candidate) => candidate.id === id)!;
      const { player } = result.current.demo;
      expect(result.current.game.discoveredMonumentIds).not.toContain(id);
      expect(haversineDistance(player!, monument.location)).toBeCloseTo(MONUMENT_DISTANCE_M, 0);
      expect(focus.mock.lastCall![1]).toBeGreaterThan(POI_MIN_ZOOM);
      await act(async () => {
        expect(result.current.game.actions.discoverMonument(monument, player, null)).toBe(true);
      });
      seen.add(id);
    }
    expect(seen.size).toBe(5);
  });

  it('resets to an empty game at the starting point, on the phone too', async () => {
    const result = await start();
    await act(async () => {
      result.current.demo.setWeather('rain');
      const monument = result.current.demo.jumpNearMonument()!;
      result.current.game.actions.discoverMonument(monument, monument.location, 'rain');
      result.current.game.actions.addSimulatedSteps(1000);
    });
    expect(await AsyncStorage.getItem(PROGRESS_KEY)).not.toBeNull();
    expect(result.current.game.celebrations.length).toBeGreaterThan(0);

    await act(async () => result.current.demo.reset());
    // Steps are saved with a delay, which must not bring the old game back.
    await wait(10_000);
    expect(await AsyncStorage.getItem(PROGRESS_KEY)).toBeNull();
    expect(result.current.demo).toMatchObject({ isActive: true, hasMoved: false, weather: null, player: START_POSITION });
    expect(result.current.game).toMatchObject({ discoveredMonumentIds: [], celebrations: [] });
    expect(result.current.game.stats).toMatchObject({ xp: { total: 0 }, level: { level: 1 } });
  });
});
