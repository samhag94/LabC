import { join } from 'node:path';
import { hashEngineSources } from '../../scripts/engineHash';
import mapEngine from '../map/generated/mapEngine.json';
import { getBundledMapDatasets, getMunicipalityBoundary } from '../services/dataRepository';
import { parseMapMessage, parseRNMessage } from '../types/mapBridge';
import { buildMapWorld, landmarkFor, STARTER_REVEALED } from '../utils/mapWorld';
import { isRevealed } from '../utils/mapVisibility';
import { describePoi, formatDistance } from '../utils/poiInfo';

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

  it('starts with Gömmaren and Huddinge centrum revealed, but not Orlången', () => {
    expect(isRevealed({ lat: 59.2528, lng: 17.919 }, STARTER_REVEALED)).toBe(true);
    expect(isRevealed({ lat: 59.2367, lng: 17.9819 }, STARTER_REVEALED)).toBe(true);
    expect(isRevealed({ lat: 59.2012, lng: 18.0272 }, STARTER_REVEALED)).toBe(false);
  });

  it('describes tapped places in Swedish without giving away undiscovered ones', () => {
    const fort = data.monuments.find(({ type }) => type === 'Fornborg')!;
    const tap = { id: fort.id, kind: 'monument' as const };
    const unknown = describePoi(data, { ...tap, distanceMeters: 320 }, [])!;
    expect(unknown).toMatchObject({ title: 'Okänd fornlämning', facts: ['320 m bort'] });
    expect(JSON.stringify(unknown)).not.toContain('Fornborg');
    expect(describePoi(data, { ...tap, distanceMeters: 20 }, [])!.body).toContain('framme');
    expect(describePoi(data, { ...tap, distanceMeters: null }, [fort.id])!.title).toBe(fort.name);

    const poi = (kind: 'firepit' | 'reserve' | 'trail', id: string) => describePoi(data, { id, kind, distanceMeters: 1240 }, []);
    expect(poi('firepit', data.firepits[0]!.id)!.facts).toContain('1,2 km bort');
    expect(poi('reserve', data.reserves[0]!.id)!.facts).toContain('Naturreservat');
    expect(poi('trail', data.trails[0]!.id)!.title).toBe(data.trails[0]!.name);
    expect(poi('trail', 'saknas')).toBeNull();
  });

  it('rounds distances like a person would', () => {
    expect([3, 48, 997, 2440, 83_861].map(formatDistance)).toEqual(['5 m', '50 m', '1,0 km', '2,4 km', '84 km']);
  });
});
