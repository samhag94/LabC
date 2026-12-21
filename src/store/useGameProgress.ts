/**
 * The player's progress, saved on the phone. There is no login and no server.
 *
 * `createGameStore` holds the state and writes it to AsyncStorage. The hook
 * connects it to React and adds the calculated numbers. All rules are in
 * `progressState.ts`.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useEffect, useMemo, useState, useSyncExternalStore } from 'react';
import { AppState } from 'react-native';
import type { LatLng, Monument, WeatherCategory } from '../types/geo';
import type { RevealedCircle } from '../types/mapBridge';
import { toCircles } from '../utils/exploration';
import {
  addSteps,
  awardBadges,
  celebrate,
  discoverMonument,
  getStats,
  NEW_GAME,
  parseProgress,
  visitPlace,
  type Celebration,
  type GameProgress,
  type GameStats,
  type GameWorld,
} from './progressState';

export const PROGRESS_KEY = 'aventyrskarta:progress:v1';

/** Steps arrive every second, so they are saved less often than discoveries. */
const STEP_SAVE_DELAY_MS = 3000;

/** A celebration waiting to be shown. */
export interface QueuedCelebration extends Celebration {
  id: number;
}

interface Snapshot {
  progress: GameProgress;
  /** False until the saved game has been read. */
  isLoaded: boolean;
  /** First in line is the one to show. */
  celebrations: QueuedCelebration[];
}

export type GameStore = ReturnType<typeof createGameStore>;

export function createGameStore(boundary: GameWorld['boundary']) {
  let snapshot: Snapshot = { progress: NEW_GAME, isLoaded: false, celebrations: [] };
  let canSave = false;
  let saveTimer: ReturnType<typeof setTimeout> | null = null;
  let nextId = 1;
  const listeners = new Set<() => void>();

  const set = (change: Partial<Snapshot>) => {
    snapshot = { ...snapshot, ...change };
    listeners.forEach((listener) => listener());
  };

  /** Writes the game now. A full disk must not stop the player. */
  const save = async (): Promise<void> => {
    if (saveTimer) clearTimeout(saveTimer);
    saveTimer = null;
    if (!canSave) return;
    try {
      await AsyncStorage.setItem(PROGRESS_KEY, JSON.stringify(snapshot.progress));
    } catch (error) {
      console.warn('Kunde inte spara äventyret', error);
    }
  };

  const queue = (news: Celebration[]): QueuedCelebration[] => {
    const celebrations = [...snapshot.celebrations];
    for (const item of news) {
      const last = celebrations.at(-1);
      // New land comes all the time while walking, so it shares one banner.
      if (item.kind === 'land' && last?.kind === 'land') {
        const xp = last.xp + item.xp;
        celebrations[celebrations.length - 1] = { ...last, xp, title: `+${xp} XP!` };
      } else {
        celebrations.push({ ...item, id: nextId++ });
      }
    }
    return celebrations;
  };

  /** Runs an action and then hands out badges, celebrations and a save. */
  const apply = (action: (progress: GameProgress, now: Date) => GameProgress, saveDelay = 0): boolean => {
    // An action before the saved game is read would be overwritten by it.
    if (!snapshot.isLoaded) return false;
    const now = new Date();
    const before = snapshot.progress;
    const changed = action(before, now);
    if (changed === before) return false;
    const progress = awardBadges(changed, boundary, now);
    set({ progress, celebrations: queue(celebrate(before, progress, boundary)) });
    if (saveDelay === 0) void save();
    else saveTimer ??= setTimeout(() => void save(), saveDelay);
    return true;
  };

  const countSteps = (count: number): void => {
    apply((progress, now) => addSteps(progress, count, now), STEP_SAVE_DELAY_MS);
  };

  return {
    getSnapshot: () => snapshot,
    subscribe: (listener: () => void) => {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
    load: async (): Promise<void> => {
      if (snapshot.isLoaded) return;
      try {
        const saved = parseProgress(await AsyncStorage.getItem(PROGRESS_KEY));
        canSave = true;
        set({ progress: saved ?? NEW_GAME, isLoaded: true });
      } catch (error) {
        // The save may be fine although it could not be read, so leave it alone.
        console.warn('Kunde inte läsa det sparade äventyret', error);
        set({ isLoaded: true });
      }
    },
    save,
    actions: {
      /** Steps from the pedometer since the last call. */
      addSteps: countSteps,
      /** Steps from demo mode. They count exactly like real ones. */
      addSimulatedSteps: countSteps,
      /** The player is at a place, for real or in demo mode. */
      visitPlace: (point: LatLng, world: GameWorld): boolean =>
        apply((progress, now) => visitPlace(progress, point, world, now)),
      /** Returns false if the player is too far away or has been here before. */
      discoverMonument: (
        monument: Pick<Monument, 'id' | 'name' | 'type' | 'location'>,
        player: LatLng | null,
        weather: WeatherCategory | null,
      ): boolean => apply((progress, now) => discoverMonument(progress, monument, player, weather, now)),
      /** Deletes the saved game and starts over. Cannot be undone. */
      resetProgress: async (): Promise<void> => {
        if (!snapshot.isLoaded) return;
        if (saveTimer) clearTimeout(saveTimer);
        saveTimer = null;
        // The old save is gone on purpose, so new progress may be written.
        canSave = true;
        set({ progress: NEW_GAME, celebrations: [] });
        try {
          await AsyncStorage.removeItem(PROGRESS_KEY);
        } catch (error) {
          console.warn('Kunde inte ta bort det sparade äventyret', error);
        }
      },
      /** Clears the dot on the journal button. */
      markBadgesSeen: (): void => {
        apply((progress) => (progress.unseenBadges.length > 0 ? { ...progress, unseenBadges: [] } : progress));
      },
      /** Removes a celebration once it has been shown. */
      dismissCelebration: (id: number): void =>
        set({ celebrations: snapshot.celebrations.filter((celebration) => celebration.id !== id) }),
    },
  };
}

export interface Game extends Snapshot {
  stats: GameStats;
  /** Everything that is shown in 3D on the map. */
  revealed: RevealedCircle[];
  discoveredMonumentIds: string[];
  actions: GameStore['actions'];
}

export function useGameProgress(boundary: GameWorld['boundary']): Game {
  const [store] = useState(() => createGameStore(boundary));
  const snapshot = useSyncExternalStore(store.subscribe, store.getSnapshot);
  const { progress } = snapshot;

  useEffect(() => {
    void store.load();
    const subscription = AppState.addEventListener('change', (state) => {
      if (state !== 'active') void store.save();
    });
    return () => {
      subscription.remove();
      void store.save();
    };
  }, [store]);

  const stats = useMemo(() => getStats(progress, boundary), [progress, boundary]);
  const { starters, places, monuments } = progress;
  // Stable while walking on known land, so that the map is not sent it again.
  const revealed = useMemo(() => [...starters, ...toCircles(places)], [starters, places]);
  const discoveredMonumentIds = useMemo(() => Object.keys(monuments), [monuments]);

  return { ...snapshot, stats, revealed, discoveredMonumentIds, actions: store.actions };
}
