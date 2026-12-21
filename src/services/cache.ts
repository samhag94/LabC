/**
 * TTL cache on top of AsyncStorage with graceful degradation:
 * fresh cache -> live API -> stale cache -> bundled fallback.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import type { DataResult } from '../types/geo';

/** Bump the version when the shape of cached data changes. */
const KEY_PREFIX = 'aventyrskarta:v1:';

interface CacheEntry<T> {
  /** Epoch milliseconds. */
  fetchedAt: number;
  data: T;
}

export interface CachedSourceOptions<T> {
  key: string;
  ttlMs: number;
  /** Loads live data. Must throw if the response is unusable. */
  fetcher: () => Promise<T>;
  /** Bundled data for when there is neither network nor cache. */
  fallback?: { data: T; fetchedAt: string };
  /** Skip the fresh-cache step (pull to refresh). */
  forceRefresh?: boolean;
}

/** Reads an entry. Missing or corrupt entries are both returned as null. */
export async function readCache<T>(key: string): Promise<CacheEntry<T> | null> {
  try {
    const raw = await AsyncStorage.getItem(KEY_PREFIX + key);
    if (!raw) return null;
    const entry = JSON.parse(raw) as CacheEntry<T>;
    return typeof entry?.fetchedAt === 'number' && entry.data != null ? entry : null;
  } catch {
    return null;
  }
}

/** Stores an entry. A full disk must never break the app, so errors are ignored. */
export async function writeCache<T>(key: string, data: T, fetchedAt = Date.now()): Promise<void> {
  try {
    await AsyncStorage.setItem(KEY_PREFIX + key, JSON.stringify({ fetchedAt, data }));
  } catch (error) {
    console.warn(`Kunde inte spara ${key} i cachen`, error);
  }
}

/** Removes everything this app has cached, and nothing else. */
export async function clearCache(): Promise<void> {
  const keys = await AsyncStorage.getAllKeys();
  await AsyncStorage.multiRemove(keys.filter((key) => key.startsWith(KEY_PREFIX)));
}

/**
 * Loads a dataset through the cache and reports where it came from.
 * Only throws if the live request fails and there is no older data at all.
 */
export async function loadCached<T>(options: CachedSourceOptions<T>): Promise<DataResult<T>> {
  const { key, ttlMs, fetcher, fallback, forceRefresh = false } = options;
  const cached = await readCache<T>(key);
  const age = cached ? Date.now() - cached.fetchedAt : Infinity;
  if (cached && !forceRefresh && age >= 0 && age < ttlMs) {
    return toResult(cached, 'cache');
  }

  try {
    const data = await fetcher();
    const fetchedAt = Date.now();
    await writeCache(key, data, fetchedAt);
    return toResult({ data, fetchedAt }, 'live');
  } catch (cause) {
    const error = cause instanceof Error ? cause.message : String(cause);
    if (cached) return { ...toResult(cached, 'cache'), error };
    if (fallback) return { ...fallback, source: 'fallback', error };
    throw cause;
  }
}

function toResult<T>(entry: CacheEntry<T>, source: 'live' | 'cache'): DataResult<T> {
  return { data: entry.data, source, fetchedAt: new Date(entry.fetchedAt).toISOString() };
}
