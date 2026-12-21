import { HUDDINGE_BBOX, HUDDINGE_CENTER } from '../constants/huddinge';
import { fetchJson, mapLimit } from '../services/api/http';
import {
  buildFirepitQuery,
  fetchFirepits,
  parseFirepits,
  type OverpassElement,
  type OverpassResponse,
} from '../services/api/overpass';
import { describeSymbol, fetchForecast, parseForecast, selectSnapshot } from '../services/api/smhi';
import overpassJson from './fixtures/overpass.json';
import smhi from './fixtures/smhi.json';
import { mockFetch } from './mockFetch';

const overpass = overpassJson as unknown as OverpassResponse;
const pit = (id: number, extra: Partial<OverpassElement> = {}): OverpassElement => ({
  type: 'node',
  id,
  lat: 59.2,
  lon: 18 + id / 100,
  tags: { leisure: 'firepit' },
  ...extra,
});

describe('SMHI', () => {
  const forecast = parseForecast(smhi);

  it('parses a real SNOW1gv1 forecast', () => {
    expect(forecast).toHaveLength(3);
    expect(forecast[0]).toEqual({
      temperature: 3.3,
      windSpeed: 3.2,
      precipitationMm: 0.1,
      cloudCover: 1,
      symbolCode: 6,
      category: 'cloudy',
      description: 'Mulet',
      forecastTime: '2026-12-21T15:00:00Z',
    });
    expect(forecast[1]).toMatchObject({ category: 'rain', description: 'Lätt regn' });
  });

  it('skips steps with missing core values and defaults the others', () => {
    const step = (data: Record<string, number>) => ({ time: '2026-01-01T00:00:00Z', data });
    const parsed = parseForecast({
      referenceTime: '',
      timeSeries: [
        step({ air_temperature: 9999, symbol_code: 1 }),
        step({ air_temperature: 1 }),
        step({ air_temperature: -5, symbol_code: 27, wind_speed: 9999 }),
      ],
    });
    expect(parsed).toHaveLength(1);
    expect(parsed[0]).toMatchObject({ temperature: -5, windSpeed: 0, category: 'snow' });
  });

  it('has a description for all 27 symbols', () => {
    const codes = Array.from({ length: 27 }, (_, i) => i + 1);
    expect(codes.map((code) => describeSymbol(code).description)).not.toContain('Okänt väder');
    expect(describeSymbol(7).category).toBe('fog');
    expect(describeSymbol(10).category).toBe('heavy_rain');
    expect(describeSymbol(11).category).toBe('thunder');
    expect(describeSymbol(99)).toEqual({ description: 'Okänt väder', category: 'cloudy' });
  });

  it('selects the step closest in time', () => {
    expect(selectSnapshot(forecast, new Date('2026-12-21T15:40:00Z'))).toBe(forecast[1]);
    expect(selectSnapshot(forecast, new Date('2020-01-01T00:00:00Z'))).toBe(forecast[0]);
    expect(selectSnapshot([])).toBeNull();
  });

  it('requests longitude before latitude', async () => {
    const urls = mockFetch(() => smhi);
    await fetchForecast(HUDDINGE_CENTER);
    expect(urls[0]).toContain('/snow1g/version/1/geotype/point/lon/17.981900/lat/59.236700/data.json');
  });
});

describe('Overpass', () => {
  it('builds a query in south, west, north, east order', () => {
    expect(buildFirepitQuery(HUDDINGE_BBOX)).toContain('nwr["leisure"="firepit"](59.14,17.78,59.3,18.2)');
  });

  it('parses real nodes and ways and drops sites for customers only', () => {
    const firepits = parseFirepits(overpass);
    expect(firepits.map((f) => f.id)).toEqual([
      'osm:node/2309781530',
      'osm:node/2508475961',
      'osm:node/1747122430',
      'osm:way/239871466',
    ]);
    expect(firepits[2]).toMatchObject({
      name: 'Eldplats med vindskydd',
      hasShelter: true,
      description: 'Vindskydd finns. Sköts av Huddinge kommun.',
    });
    expect(firepits[3]!.location).toEqual({ lat: 59.1620738, lng: 17.8816423 });
  });

  it('merges duplicates and prefers the proper firepit', () => {
    const picnicSite = pit(1, { id: 9, tags: { fireplace: 'yes', amenity: 'shelter' } });
    const firepits = parseFirepits({ elements: [picnicSite, pit(1), pit(2)] });
    expect(firepits.map((f) => [f.id, f.hasShelter])).toEqual([['osm:node/1', true], ['osm:node/2', false]]);
  });

  it('leaves out homes and private sites', () => {
    const elements = [
      pit(1, { tags: { building: 'house', fireplace: 'yes' } }),
      pit(2, { tags: { leisure: 'firepit', access: 'private' } }),
    ];
    expect(parseFirepits({ elements })).toEqual([]);
  });

  it('moves on when a mirror sends HTML with status 200 or is empty', async () => {
    const replies = ['<html>runtime error</html>', { elements: [] }, overpass];
    const urls = mockFetch(() => replies.shift());
    await expect(fetchFirepits(HUDDINGE_BBOX)).resolves.toHaveLength(4);
    expect(new Set(urls).size).toBe(3);
  });

  it('reports every server when all fail', async () => {
    mockFetch(() => ({ status: 502 }));
    await expect(fetchFirepits(HUDDINGE_BBOX)).rejects.toThrow(/overpass-api\.de.*kumi.*private\.coffee/);
  });

  it('treats a server-side timeout as an error', () => {
    expect(() => parseFirepits({ elements: [], remark: 'runtime error: Query timed out' })).toThrow('timed out');
  });
});

describe('http helpers', () => {
  it('aborts slow requests', async () => {
    global.fetch = jest.fn(
      (_url, init) =>
        new Promise((_resolve, reject) => {
          init?.signal?.addEventListener('abort', () => reject(new Error('aborted')));
        }),
    ) as typeof fetch;
    await expect(fetchJson('https://example.org/x', { timeoutMs: 10 })).rejects.toThrow(
      'example.org svarade inte inom 0.01 s',
    );
  });

  it('limits concurrency and keeps the order', async () => {
    let active = 0;
    let peak = 0;
    const result = await mapLimit([3, 1, 2, 0], 2, async (n) => {
      peak = Math.max(peak, ++active);
      await new Promise((resolve) => setTimeout(resolve, n));
      active--;
      return n * 10;
    });
    expect(result).toEqual([30, 10, 20, 0]);
    expect(peak).toBe(2);
  });
});
