import { join } from 'node:path';
import { hashEngineSources } from '../../scripts/engineHash';
import mapEngine from '../map/generated/mapEngine.json';
import { getBundledMapDatasets, getMunicipalityBoundary } from '../services/dataRepository';
import { parseMapMessage, parseRNMessage } from '../types/mapBridge';
import { NEW_GAME, START_POSITION } from '../store/progressState';
import { buildMapWorld, landmarkFor } from '../utils/mapWorld';
import { isRevealed } from '../utils/mapVisibility';
import { formatCount, formatDate, formatDistance, formatPercent } from '../utils/format';
import { describePoi } from '../utils/poiInfo';

describe('bundled engine', () => {
  it('is built from the current sources (run `npm run build:map` if this fails)', () => {
    expect(mapEngine.sourceHash).toBe(hashEngineSources(join(__dirname, '..', '..')));
  });

  it('never loads anything from the network', () => {
    expect(mapEngine.html).not.toMatch(/<(script|link|img|iframe)[^>]+(src|href)=/i);
    expect(mapEngine.html).not.toMatch(/@import|url\(\s*["']?https?:/i);
  });
});

describe('message protocol', () => {
  it('accepts known messages and ignores everything else', () => {
    expect(parseMapMessage('{"type":"MAP_TAPPED","lat":59.2,"lng":18}')).toEqual({ type: 'MAP_TAPPED', lat: 59.2, lng: 18 });
    expect(parseRNMessage('{"type":"ZOOM_BY","delta":1}')).toEqual({ type: 'ZOOM_BY', delta: 1 });
    // The directions are separate.
    expect(parseRNMessage('{"type":"MAP_READY"}')).toBeNull();
    for (const raw of ['{broken', 'null', '{"type":"OTHER"}', '7', undefined, {}]) {
      expect(parseMapMessage(raw)).toBeNull();
    }
  });
});

describe('buildMapWorld', () => {
  const data = getBundledMapDatasets();
  const world = buildMapWorld(data, getMunicipalityBoundary());

  it('contains everything on the map in compact form', () => {
    expect(world.monuments).toHaveLength(769);
    expect(world.reserves).toHaveLength(13);
    expect(world.firepits).toHaveLength(108);
    expect(world.trails.length).toBeGreaterThan(40);
    expect(world.boundary).toHaveLength(1);
    expect(JSON.stringify(world).length).toBeLessThan(500_000);
  });

  it('gives each kind of monument a fitting landmark', () => {
    expect(landmarkFor('Runristning')).toBe('runestone');
    expect(landmarkFor('Gravfält')).toBe('stone_circle');
    expect(landmarkFor('Stensättning')).toBe('stone_circle');
    expect(landmarkFor('Fornborg')).toBe('fort');
    expect(landmarkFor('Hög')).toBe('mound');
    expect(landmarkFor('Boplats')).toBe('camp');
    expect(landmarkFor('Något helt annat')).toBe('cairn');
  });

  it('starts with a small revealed area around the starting point', () => {
    expect(isRevealed(START_POSITION, NEW_GAME.starters)).toBe(true);
    expect(isRevealed({ lat: 59.2367, lng: 17.9819 }, NEW_GAME.starters)).toBe(false);
  });

  it('describes tapped places in Swedish without giving away undiscovered ones', () => {
    const fort = data.monuments.find(({ type }) => type === 'Fornborg')!;
    const tap = { id: fort.id, kind: 'monument' as const };
    const unknown = describePoi(data, { ...tap, distanceMeters: 320 }, [])!;
    expect(unknown).toMatchObject({ title: 'Oupptäckt fornlämning', facts: ['320 m bort'] });
    expect(JSON.stringify(unknown)).not.toContain('Fornborg');
    expect(describePoi(data, { ...tap, distanceMeters: 20 }, [])!.body).toContain('framme');
    expect(describePoi(data, { ...tap, distanceMeters: null }, [fort.id])!.title).toBe(fort.name);

    const poi = (kind: 'firepit' | 'reserve' | 'trail', id: string) => describePoi(data, { id, kind, distanceMeters: 1240 }, []);
    expect(poi('firepit', data.firepits[0]!.id)!.facts).toContain('1,2 km bort');
    expect(poi('reserve', data.reserves[0]!.id)!.facts).toContain('Naturreservat');
    expect(poi('trail', data.trails[0]!.id)!.title).toBe(data.trails[0]!.name);
    expect(poi('trail', 'saknas')).toBeNull();
  });

  it('writes numbers, shares and dates in Swedish', () => {
    expect([3, 48, 997, 2440, 83_861].map(formatDistance)).toEqual(['5 m', '50 m', '1,0 km', '2,4 km', '84 km']);
    expect([0, 999, 1234, 1_234_567].map(formatCount)).toEqual(['0', '999', '1\u00A0234', '1\u00A0234\u00A0567']);
    expect([0, 0.0004, 0.0123, 0.366, 0.9999, 1].map(formatPercent)).toEqual(
      ['0', '<0,1', '1,2', '37', '99', '100'].map((text) => `${text}\u00A0%`),
    );
    expect(formatDate(new Date(2026, 11, 21, 23, 30).toISOString())).toBe('21 december 2026');
  });
});
