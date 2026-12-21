/**
 * The app's single entry point for data. Screens call these functions and never
 * talk to an API client directly. Every dataset goes through the TTL cache and
 * ends in a bundled fallback, so all of them resolve even without network.
 */
import {
  HUDDINGE_BBOX,
  HUDDINGE_CENTER,
  HUDDINGE_MUNICIPALITY_CODE,
  HUDDINGE_MUNICIPALITY_NAME,
  HUDDINGE_TRAIL_IDS,
} from '../constants/huddinge';
import type {
  DataResult,
  Firepit,
  Monument,
  MonumentHistory,
  NatureReserve,
  Trail,
  WeatherSnapshot,
} from '../types/geo';
import { fetchMonumentHistory } from './api/ksamsok';
import { fetchNatureReserves, fetchTrails } from './api/naturvardsverket';
import { fetchFirepits } from './api/overpass';
import { fetchMonuments } from './api/raa';
import { fetchForecast, selectSnapshot } from './api/smhi';
import { loadCached } from './cache';

const MINUTE = 60_000;
const DAY = 24 * 60 * MINUTE;

/** How long each dataset counts as fresh. */
export const TTL_MS = {
  weather: 30 * MINUTE,
  firepits: DAY,
  monuments: 7 * DAY,
  reserves: 7 * DAY,
  trails: 7 * DAY,
  history: 30 * DAY,
} as const;

export interface LoadOptions {
  /** Ignore a fresh cache and ask the API (pull to refresh). */
  forceRefresh?: boolean;
}

interface Bundle<T> {
  fetchedAt: string;
  data: T[];
}

/**
 * Loads a list dataset. An empty live answer counts as a failure: Huddinge has
 * data in every category, so empty means that a service is misbehaving.
 */
function loadList<T>(
  key: keyof typeof TTL_MS,
  fetcher: () => Promise<T[]>,
  fallback: Bundle<T>,
  options: LoadOptions = {},
): Promise<DataResult<T[]>> {
  return loadCached({
    key,
    ttlMs: TTL_MS[key],
    fallback,
    forceRefresh: options.forceRefresh,
    fetcher: async () => {
      const data = await fetcher();
      if (data.length === 0) throw new Error('Tomt svar från tjänsten');
      return data;
    },
  });
}

// `require` keeps the bundles lazy: Metro evaluates a JSON module on first use.

/** Ancient monuments and other cultural remains (RAÄ). */
export function getMonuments(options?: LoadOptions): Promise<DataResult<Monument[]>> {
  return loadList(
    'monuments',
    () => fetchMonuments(HUDDINGE_MUNICIPALITY_NAME),
    require('../data/fallback/monuments.json') as Bundle<Monument>,
    options,
  );
}

/** Nature reserves that lie wholly or partly in Huddinge (Naturvårdsregistret). */
export function getNatureReserves(options?: LoadOptions): Promise<DataResult<NatureReserve[]>> {
  return loadList(
    'reserves',
    () => fetchNatureReserves(HUDDINGE_MUNICIPALITY_CODE),
    require('../data/fallback/reserves.json') as Bundle<NatureReserve>,
    options,
  );
}

/** Trails (Naturvårdsverket Friluftsliv). */
export function getTrails(options?: LoadOptions): Promise<DataResult<Trail[]>> {
  return loadList(
    'trails',
    () => fetchTrails(HUDDINGE_TRAIL_IDS, HUDDINGE_BBOX),
    require('../data/fallback/trails.json') as Bundle<Trail>,
    options,
  );
}

/** Firepits (OpenStreetMap). */
export function getFirepits(options?: LoadOptions): Promise<DataResult<Firepit[]>> {
  return loadList(
    'firepits',
    () => fetchFirepits(HUDDINGE_BBOX),
    require('../data/fallback/firepits.json') as Bundle<Firepit>,
    options,
  );
}

/**
 * Weather right now (SMHI). The whole forecast is cached, so the right step can
 * still be picked for about ten days without network. The bundled forecast is
 * only a sample: check `source === 'fallback'` before presenting it as current.
 */
export async function getWeather(options?: LoadOptions): Promise<DataResult<WeatherSnapshot>> {
  const forecast = await loadList(
    'weather',
    () => fetchForecast(HUDDINGE_CENTER),
    require('../data/fallback/weather.json') as Bundle<WeatherSnapshot>,
    options,
  );
  const snapshot = selectSnapshot(forecast.data);
  if (!snapshot) throw new Error('Väderprognosen är tom');
  return { ...forecast, data: snapshot };
}

/**
 * Full RAÄ text and photos for one monument, loaded when its card is opened.
 * Offline and uncached it falls back to the short description.
 */
export function getMonumentHistory(
  monument: Monument,
  options: LoadOptions = {},
): Promise<DataResult<MonumentHistory>> {
  return loadCached({
    key: `history:${monument.id}`,
    ttlMs: TTL_MS.history,
    fetcher: () => fetchMonumentHistory(monument),
    forceRefresh: options.forceRefresh,
    fallback: {
      fetchedAt: (require('../data/fallback/monuments.json') as Bundle<Monument>).fetchedAt,
      data: {
        uri: monument.uri,
        descriptions: monument.shortDescription ? [monument.shortDescription] : [],
        timePeriod: null,
        images: [],
        sourceUrl: monument.fornsokUrl,
      },
    },
  });
}
