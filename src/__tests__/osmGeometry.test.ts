import { HUDDINGE_BBOX } from '../constants/huddinge';
import lakesBundle from '../data/fallback/lakes.json';
import osmTrailsBundle from '../data/fallback/osmTrails.json';
import boundaryBundle from '../data/fallback/boundary.json';
import {
  buildLakeQuery,
  buildTrailQuery,
  closeAlongBox,
  fetchLakes,
  joinSegments,
  parseBoundary,
  parseLakes,
  parseOsmTrails,
} from '../services/api/osmGeometry';
import type { OverpassResponse } from '../services/api/overpass';
import type { BBox, Lake, PolygonRings, Position, Trail } from '../types/geo';
import { isPointInPolygons, polygonAreaHa } from '../utils/coordinates';
import lakesJson from './fixtures/osmLakes.json';
import trailsJson from './fixtures/osmTrails.json';
import { mockFetch } from './mockFetch';

const lakesResponse = lakesJson as unknown as OverpassResponse;
const trailsResponse = trailsJson as unknown as OverpassResponse;
const way = (ref: number, points: [number, number][], role = 'outer') => ({
  type: 'way' as const,
  ref,
  role,
  geometry: points.map(([lon, lat]) => ({ lat, lon })),
});

describe('joinSegments', () => {
  it('joins segments that point in different directions', () => {
    const lines = joinSegments([[[0, 0], [1, 0]], [[2, 0], [1, 0]], [[-1, 0], [0, 0]], [[9, 9], [8, 8]]]);
    expect(lines).toHaveLength(2);
    expect(lines[0]).toEqual([[-1, 0], [0, 0], [1, 0], [2, 0]]);
  });

  it('stops when a ring is closed', () => {
    const square: Position[][] = [[[0, 0], [1, 0], [1, 1]], [[1, 1], [0, 1], [0, 0]], [[0, 0], [-5, 0]]];
    expect(joinSegments(square)).toHaveLength(2);
  });
});

describe('trails', () => {
  const trails = parseOsmTrails(trailsResponse);

  it('parses real routes and merges the sections of Huddingeleden', () => {
    expect(trails.map(({ name }) => name)).toEqual(['Gömmarrundan', 'Huddingeleden']);
    expect(trails[0]).toMatchObject({ id: 'osm:relation/7012963', marking: 'Orange', source: 'openstreetmap' });
    expect(trails[0]!.lengthMeters).toBeGreaterThan(3000);
    expect(trails[0]!.lengthMeters).toBeLessThan(4000);
  });

  it('draws a shared way once, splits clipped ways and skips what is not a trail', () => {
    const parsed = parseOsmTrails({
      elements: [
        { type: 'relation', id: 1, tags: { name: 'Led (1)' }, members: [way(7, [[18, 59.2], [18.01, 59.2]])] },
        { type: 'relation', id: 2, tags: { name: 'Led (2)' }, members: [way(7, [[18, 59.2], [18.01, 59.2]])] },
        { type: 'relation', id: 3, tags: { name: 'Visättra discgolfbana' }, members: [way(8, [[18, 59], [18, 59.1]])] },
        { type: 'relation', id: 4, tags: {}, members: [way(9, [[18, 59], [18, 59.1]])] },
        {
          type: 'relation',
          id: 5,
          tags: { name: 'Klippt' },
          members: [{ type: 'way', ref: 10, role: '', geometry: [
            { lat: 59.2, lon: 18 }, { lat: 59.21, lon: 18 }, null, { lat: 59.23, lon: 18 }, { lat: 59.24, lon: 18 },
          ] }],
        },
      ],
    });
    expect(parsed.map(({ name, lines }) => [name, lines.length])).toEqual([['Led', 1], ['Klippt', 2]]);
  });

  it('asks only for trails in the box and refuses half answers', () => {
    expect(buildTrailQuery(HUDDINGE_BBOX)).toContain('(59.14,17.78,59.3,18.2)');
    expect(() => parseOsmTrails({ elements: [], remark: 'runtime error: timed out' })).toThrow('Overpass');
  });
});

describe('lakes', () => {
  it('parses Gömmaren with its island and closes Drevviken at the edge of the map', () => {
    const lakes = parseLakes(lakesResponse, HUDDINGE_BBOX);
    expect(lakes.map(({ name }) => name)).toEqual(['Drevviken', 'Gömmaren']);
    const [drevviken, gommaren] = lakes as [Lake, Lake];
    expect(drevviken.areaHa).toBeGreaterThan(450);
    expect(drevviken.areaHa).toBeLessThan(600);
    expect(gommaren.areaHa).toBeCloseTo(20.5, 0);
    for (const { polygons, center } of lakes) {
      expect(isPointInPolygons(center, polygons)).toBe(true);
      polygons.flat().forEach((ring) => expect(ring[0]).toEqual(ring[ring.length - 1]));
    }
  });

  it('skips ponds, rivers and lakes outside the map', () => {
    const square = (id: number, lng: number, size: number) => ({
      type: 'way' as const,
      id,
      tags: { name: `Sjö ${id}` },
      geometry: way(0, [[lng, 59.2], [lng + size, 59.2], [lng + size, 59.2 + size], [lng, 59.2 + size], [lng, 59.2]]).geometry,
    });
    const lakes = parseLakes({ elements: [square(1, 18, 0.01), square(2, 18, 0.0005), square(3, 19, 0.01)] }, HUDDINGE_BBOX);
    expect(lakes.map(({ id }) => id)).toEqual(['osm:way/1']);
    expect(buildLakeQuery(HUDDINGE_BBOX)).toContain('"water"!~"^(river');
  });

  it('is fetched from the next mirror when one is down', async () => {
    const urls = mockFetch((url) => (url.includes('overpass-api.de') ? { status: 504 } : lakesResponse));
    expect(await fetchLakes(HUDDINGE_BBOX)).toHaveLength(2);
    expect(urls).toHaveLength(2);
  });
});

describe('closeAlongBox', () => {
  const box: BBox = { west: 0, south: 0, east: 10, north: 10 };
  const area = (rings: Position[][]) => rings.reduce((sum, ring) => sum + polygonAreaHa([ring]), 0);

  it('cuts off a bay along the edge, or a corner when it reaches around one', () => {
    const bay = closeAlongBox([[[10, 6], [7, 5], [10, 4]]], box);
    expect(bay).toHaveLength(1);
    expect(isPointInPolygons({ lat: 5, lng: 9 }, [bay as PolygonRings])).toBe(true);

    const corner = closeAlongBox([[[4, 10], [4, 7], [0, 7]]], box);
    expect(corner[0]).toContainEqual([0, 10]);
    expect(isPointInPolygons({ lat: 9.5, lng: 0.5 }, [corner as PolygonRings])).toBe(true);
  });

  it('takes the side with islands as water even if it is larger', () => {
    const shore: Position[][] = [[[4, 10], [4, 0]]];
    const island: Position[] = [[7, 5], [8, 5], [8, 6], [7, 5]];
    const west = closeAlongBox(shore, box);
    const east = closeAlongBox(shore, box, [island]);
    expect(area(east)).toBeGreaterThan(area(west));
  });

  it('joins two shores of a strait into one water', () => {
    const strait = closeAlongBox([[[0, 6], [10, 6]], [[0, 4], [10, 4]]], box);
    expect(strait).toHaveLength(1);
    expect(isPointInPolygons({ lat: 5, lng: 5 }, [strait as PolygonRings])).toBe(true);
    expect(isPointInPolygons({ lat: 8, lng: 5 }, [strait as PolygonRings])).toBe(false);
    expect(closeAlongBox([], box)).toEqual([]);
  });
});

describe('bundled geography', () => {
  it('has the lakes and trails that make Huddinge recognizable', () => {
    expect((lakesBundle.data as unknown as Lake[]).map(({ name }) => name)).toEqual(
      expect.arrayContaining([
        'Mälaren', 'Drevviken', 'Magelungen', 'Orlången', 'Trehörningen', 'Gömmaren', 'Långsjön', 'Kvarnsjön',
      ]),
    );
    const trails = osmTrailsBundle.data as unknown as Trail[];
    expect(trails.map(({ name }) => name)).toEqual(
      expect.arrayContaining(['Huddingeleden', 'Gömmarrundan', 'Sörmlandsleden, etapp 5']),
    );
    expect(trails.reduce((sum, { lengthMeters }) => sum + lengthMeters, 0)).toBeGreaterThan(200_000);
  });

  it('has a municipality outline of the right size', () => {
    const [polygon] = boundaryBundle.data as unknown as PolygonRings[];
    // Huddinge covers about 141 km² with water.
    expect(polygonAreaHa(polygon!)).toBeGreaterThan(13_500);
    expect(polygonAreaHa(polygon!)).toBeLessThan(14_800);
    expect(parseBoundary({ elements: [] })).toEqual([]);
  });
});
