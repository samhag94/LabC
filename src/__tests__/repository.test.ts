import AsyncStorage from '@react-native-async-storage/async-storage';
import { HUDDINGE_BBOX, HUDDINGE_SPOTS } from '../constants/huddinge';
import { clearCache, loadCached, readCache, writeCache } from '../services/cache';
import * as repository from '../services/dataRepository';
import firepits from '../data/fallback/firepits.json';
import monuments from '../data/fallback/monuments.json';
import reserves from '../data/fallback/reserves.json';
import trails from '../data/fallback/trails.json';
import type { Monument } from '../types/geo';
import { bboxOf, bboxIntersects, isInBBox } from '../utils/coordinates';
import type { Position } from '../types/geo';
import osmTrailsFixture from './fixtures/osmTrails.json';
import overpass from './fixtures/overpass.json';
import smhi from './fixtures/smhi.json';
import { mockFetch } from './mockFetch';

const HOUR = 3_600_000;
const offline = () => mockFetch(() => Promise.reject(new Error('offline')));

beforeEach(async () => {
  await AsyncStorage.clear();
  jest.restoreAllMocks();
});

describe('loadCached', () => {
  const fallback = { data: 'bundled', fetchedAt: '2026-01-01T00:00:00.000Z' };
  const load = (fetcher: () => Promise<string>, extra = {}) =>
    loadCached({ key: 'k', ttlMs: HOUR, fetcher, fallback, ...extra });

  it('goes live first and then answers from the cache', async () => {
    const fetcher = jest.fn(async () => 'fresh');
    expect(await load(fetcher)).toMatchObject({ data: 'fresh', source: 'live' });
    expect(await load(fetcher)).toMatchObject({ data: 'fresh', source: 'cache' });
    expect(fetcher).toHaveBeenCalledTimes(1);
  });

  it('refetches when expired, when forced and when the clock has moved back', async () => {
    const fetcher = jest.fn(async () => 'fresh');
    await writeCache('k', 'old', Date.now() - 2 * HOUR);
    expect((await load(fetcher)).data).toBe('fresh');
    expect((await load(fetcher, { forceRefresh: true })).source).toBe('live');
    await writeCache('k', 'future', Date.now() + HOUR);
    expect((await load(fetcher)).data).toBe('fresh');
    expect(fetcher).toHaveBeenCalledTimes(3);
  });

  it('prefers an expired cache to the bundled data and reports the error', async () => {
    const failing = async () => Promise.reject(new Error('timeout'));
    expect(await load(failing)).toEqual({ ...fallback, source: 'fallback', error: 'timeout' });
    await writeCache('k', 'old', Date.now() - 2 * HOUR);
    expect(await load(failing)).toMatchObject({ data: 'old', source: 'cache', error: 'timeout' });
  });

  it('throws only when there is nothing at all to show', async () => {
    const failing = async () => Promise.reject(new Error('timeout'));
    await expect(load(failing, { fallback: undefined })).rejects.toThrow('timeout');
  });

  it('survives corrupt entries and a full disk', async () => {
    await writeCache('k', 'x');
    const [storageKey] = await AsyncStorage.getAllKeys();
    await AsyncStorage.setItem(storageKey!, '{broken');
    expect(await readCache('k')).toBeNull();

    jest.spyOn(console, 'warn').mockImplementation(() => {});
    jest.spyOn(AsyncStorage, 'setItem').mockRejectedValueOnce(new Error('disk full'));
    expect(await load(async () => 'fresh')).toMatchObject({ data: 'fresh', source: 'live' });
  });

  it('clears only its own keys', async () => {
    await AsyncStorage.setItem('someone-else', '1');
    await writeCache('k', 'x');
    await clearCache();
    expect(await AsyncStorage.getAllKeys()).toEqual(['someone-else']);
  });
});

describe('dataRepository', () => {
  it('serves every dataset from the bundle when offline', async () => {
    offline();
    const results = await Promise.all([
      repository.getMonuments(),
      repository.getNatureReserves(),
      repository.getTrails(),
      repository.getFirepits(),
      repository.getLakes(),
    ]);
    results.forEach((result) => {
      expect(result.source).toBe('fallback');
      expect(result.data.length).toBeGreaterThan(0);
    });
    const weather = await repository.getWeather();
    expect(weather.source).toBe('fallback');
    expect(weather.data.description).toEqual(expect.any(String));
  });

  it('merges both trail sources and reports the least fresh one', async () => {
    mockFetch((url) => (url.includes('overpass') ? osmTrailsFixture : { status: 503 }));
    const { data, source, error } = await repository.getTrails();
    expect(new Set(data.map((trail) => trail.source))).toEqual(new Set(['naturvardsverket', 'openstreetmap']));
    expect(data.map(({ name }) => name)).toContain('Gömmarrundan');
    expect(source).toBe('fallback');
    expect(error).toContain('503');
  });

  it('serves live data and caches it', async () => {
    mockFetch((url) => (url.includes('smhi') ? smhi : overpass));
    expect(await repository.getWeather()).toMatchObject({ source: 'live' });
    expect((await repository.getFirepits()).data).toHaveLength(4);
    offline();
    expect(await repository.getFirepits()).toMatchObject({ source: 'cache' });
    expect(await repository.getFirepits({ forceRefresh: true })).toMatchObject({
      source: 'cache',
      error: expect.stringContaining('Kunde inte nå overpass-api.de'),
    });
  });

  it('does not let an empty answer replace good data', async () => {
    mockFetch(() => ({ result: { totalHits: 0, records: [] } }));
    const result = await repository.getMonuments();
    expect(result.source).toBe('fallback');
    expect(result.error).toBe('Tomt svar från tjänsten');
  });

  it('shows the short description when history cannot be loaded', async () => {
    offline();
    const monument = (monuments.data as Monument[]).find((m) => m.raaNumber === 'Huddinge 24:1')!;
    const history = await repository.getMonumentHistory(monument);
    expect(history).toMatchObject({ source: 'fallback', data: { descriptions: [monument.shortDescription] } });
  });
});

describe('bundled data', () => {
  const names = (reserves.data as { name: string }[]).map((r) => r.name);

  it('contains the well-known reserves', () => {
    expect(names).toEqual(
      expect.arrayContaining(['Gömmaren', 'Paradiset', 'Orlången', 'Flemingsbergsskogen', 'Gladöskogen']),
    );
  });

  it('has WGS84 positions in or around Huddinge and unique ids', () => {
    const points = [...monuments.data, ...firepits.data, ...HUDDINGE_SPOTS];
    expect(points.filter((p) => !isInBBox(p.location, HUDDINGE_BBOX))).toEqual([]);
    const areas = [...reserves.data.map((r) => r.polygons.flat(2)), ...trails.data.map((t) => t.lines.flat())];
    areas.forEach((positions) => {
      expect(bboxIntersects(bboxOf(positions as unknown as Position[])!, HUDDINGE_BBOX)).toBe(true);
    });
    [monuments.data, firepits.data, reserves.data, trails.data].forEach((list) => {
      expect(new Set(list.map((item: { id: string }) => item.id)).size).toBe(list.length);
    });
  });
});
