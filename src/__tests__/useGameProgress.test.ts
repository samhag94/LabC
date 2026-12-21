import AsyncStorage from '@react-native-async-storage/async-storage';
import { getBundledMapDatasets, getMunicipalityBoundary } from '../services/dataRepository';
import { addSteps, NEW_GAME, parseProgress, stepsToday } from '../store/progressState';
import { createGameStore, PROGRESS_KEY } from '../store/useGameProgress';
import type { LatLng } from '../types/geo';
import { fromScene, toScene } from '../utils/mapProjection';

const boundary = getMunicipalityBoundary();
const { reserves, firepits, monuments } = getBundledMapDatasets();
const world = { boundary, reserves, firepits };
const fort = monuments.find(({ type }) => type === 'Fornborg')!;

/** A point this many metres east of another. */
const east = (from: LatLng, meters: number): LatLng => {
  const { x, z } = toScene(from);
  return fromScene({ x: x + meters, z });
};

const stores: ReturnType<typeof createGameStore>[] = [];

async function openGame() {
  const store = createGameStore(boundary);
  stores.push(store);
  await store.load();
  return { ...store.actions, store, progress: () => store.getSnapshot().progress };
}
const celebrated = (store: ReturnType<typeof createGameStore>) =>
  store.getSnapshot().celebrations.map(({ kind, title, detail }) => `${kind}: ${title} ${detail}`);

beforeEach(() => AsyncStorage.clear());
afterEach(async () => {
  jest.useRealTimers();
  // Ends the timer for steps that are waiting to be saved.
  await Promise.all(stores.splice(0).map((store) => store.save()));
});

describe('discovering monuments', () => {
  it('works within 50 m only', async () => {
    const game = await openGame();
    expect(game.discoverMonument(fort, east(fort.location, 52), null)).toBe(false);
    expect(game.discoverMonument(fort, null, null)).toBe(false);
    expect(game.progress().monuments).toEqual({});
    expect(game.discoverMonument(fort, east(fort.location, 48), 'snow')).toBe(true);
    expect(game.progress().monuments[fort.id]).toMatchObject({ name: fort.name, type: 'Fornborg', weather: 'snow' });
    // A second time gives nothing.
    expect(game.discoverMonument(fort, fort.location, null)).toBe(false);
  });

  it('celebrates the find, then badges, then the new level', async () => {
    const game = await openGame();
    game.discoverMonument(fort, fort.location, 'rain');
    expect(celebrated(game.store)).toEqual([
      `monument: +150 XP! Du upptäckte: ${fort.name}`,
      'badge: Ny badge upplåst! Första fyndet · +50 XP',
      'badge: Ny badge upplåst! Borgerövrare · +100 XP',
      'badge: Ny badge upplåst! Väderbiten · +100 XP',
      'level: Ny nivå: Skogsspanare! Du har nått nivå 3',
    ]);
    const [first] = game.store.getSnapshot().celebrations;
    game.dismissCelebration(first!.id);
    expect(celebrated(game.store)).toHaveLength(4);
  });
});

describe('walking', () => {
  it('visits reserves and firepits once, and only firepits within 50 m', async () => {
    const game = await openGame();
    const pit = firepits.find(({ name, location }) =>
      name === 'Eldplats' && firepits.every((other) => other.location === location || toScene(other.location).x !== toScene(location).x))!;
    game.visitPlace(east(pit.location, 60), world);
    expect(game.progress().firepits[pit.id]).toBeUndefined();
    game.visitPlace(east(pit.location, 40), world);
    expect(game.progress().firepits[pit.id]).toMatchObject({ name: 'Eldplats' });

    const gommaren = reserves.find(({ name }) => name === 'Gömmaren')!;
    game.visitPlace(gommaren.center, world);
    const { at } = game.progress().reserves[gommaren.id]!;
    game.visitPlace(east(gommaren.center, 30), world);
    expect(game.progress().reserves[gommaren.id]!.at).toBe(at);
  });

  it('saves places 25 m apart and merges the messages about new land', async () => {
    const game = await openGame();
    const start = { lat: 59.2367, lng: 17.9819 };
    game.visitPlace(start, world);
    expect(game.visitPlace(east(start, 10), world)).toBe(false);
    for (let meters = 30; meters <= 300; meters += 30) game.visitPlace(east(start, meters), world);
    expect(game.progress().places).toHaveLength(11);
    expect(celebrated(game.store).filter((text) => text.startsWith('land'))).toHaveLength(1);
  });

  it('gives a starting area at the first real place, but only there', async () => {
    const game = await openGame();
    game.visitPlace({ lat: 59.2, lng: 18 }, world);
    game.visitPlace({ lat: 59.201, lng: 18 }, world);
    expect(game.progress().starters).toHaveLength(2);
  });
});

describe('steps', () => {
  it('counts total and today, and starts over at midnight', () => {
    const evening = new Date(2026, 11, 21, 23, 50);
    const night = new Date(2026, 11, 22, 0, 10);
    const first = addSteps(NEW_GAME, 300, evening);
    expect(stepsToday(first, evening)).toBe(300);
    expect(stepsToday(first, night)).toBe(0);
    expect(addSteps(first, 50, night).steps).toEqual({ total: 350, today: 50, day: '2026-12-22' });
  });

  it('counts simulated steps like real ones and ignores nonsense', async () => {
    const game = await openGame();
    game.addSteps(400);
    game.addSimulatedSteps(600);
    for (const count of [0, -5, NaN, Infinity]) game.addSimulatedSteps(count);
    expect(game.progress().steps.total).toBe(1000);
    expect(Object.keys(game.progress().badges)).toEqual(['forsta-kilometern']);
  });

  it('saves steps after a short while', async () => {
    const game = await openGame();
    jest.useFakeTimers();
    game.addSteps(10);
    game.addSteps(10);
    expect(await AsyncStorage.getItem(PROGRESS_KEY)).toBeNull();
    await jest.advanceTimersByTimeAsync(3000);
    expect(parseProgress(await AsyncStorage.getItem(PROGRESS_KEY))?.steps.total).toBe(20);
  });
});

describe('saving', () => {
  it('continues where the player left off', async () => {
    const first = await openGame();
    first.visitPlace(fort.location, world);
    first.discoverMonument(fort, fort.location, null);
    first.markBadgesSeen();
    await first.store.save();
    const second = await openGame();
    expect(second.progress()).toEqual(first.progress());
    expect(second.progress().unseenBadges).toEqual([]);
    expect(celebrated(second.store)).toEqual([]);
  });

  it('ignores actions until the saved game has been read', async () => {
    const store = createGameStore(boundary);
    expect(store.actions.visitPlace(fort.location, world)).toBe(false);
    await store.load();
    expect(store.getSnapshot()).toMatchObject({ isLoaded: true, progress: NEW_GAME });
  });

  it('starts a new game when the save is broken', () => {
    for (const raw of [null, '{broken', 'null', '{}', '{"version":2,"places":[],"steps":{"total":1}}']) {
      expect(parseProgress(raw)).toBeNull();
    }
  });

  it('never overwrites a save that could not be read', async () => {
    const saved = JSON.stringify({ ...NEW_GAME, steps: { total: 5000, today: 0, day: '' } });
    await AsyncStorage.setItem(PROGRESS_KEY, saved);
    jest.spyOn(console, 'warn').mockImplementationOnce(() => {});
    jest.mocked(AsyncStorage.getItem).mockRejectedValueOnce(new Error('disk'));
    const game = await openGame();
    game.addSteps(10);
    await game.store.save();
    expect(await AsyncStorage.getItem(PROGRESS_KEY)).toBe(saved);
  });
});
