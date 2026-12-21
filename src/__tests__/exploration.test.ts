import { getBundledMapDatasets, getMunicipalityBoundary } from '../services/dataRepository';
import { NEW_GAME } from '../store/progressState';
import type { LatLng, PolygonRings, Position } from '../types/geo';
import { isPointInPolygons } from '../utils/coordinates';
import { cellsOf, countExplored, exploredCells, explorationShare, isInPlayArea, isNewPlace, toCircles } from '../utils/exploration';
import { fromScene } from '../utils/mapProjection';

const boundary = getMunicipalityBoundary();
const { reserves } = getBundledMapDatasets();
const reserve = (name: string) => reserves.find((item) => item.name === name)!;

/** Corner points of a rectangle given in scene metres. */
const ring = (x0: number, z0: number, x1: number, z1: number): Position[] =>
  [[x0, z0], [x1, z0], [x1, z1], [x0, z1], [x0, z0]].map(([x, z]) => at(x!, z!));
const at = (x: number, z: number): Position => {
  const { lat, lng } = fromScene({ x, z });
  return [lng, lat];
};

/** A dense walk over the whole rectangle around the polygons. */
function walkAll(polygons: PolygonRings[]): Position[] {
  const points = polygons.flat(2);
  const [lngs, lats] = [points.map(([lng]) => lng), points.map(([, lat]) => lat)];
  const places: Position[] = [];
  for (let lat = Math.min(...lats); lat <= Math.max(...lats) + 0.0005; lat += 0.0005) {
    for (let lng = Math.min(...lngs); lng <= Math.max(...lngs) + 0.001; lng += 0.001) places.push([lng, lat]);
  }
  return places;
}

describe('grid', () => {
  it('counts 100 m cells, minus holes', () => {
    expect(cellsOf([[ring(0, 0, 1000, 500)]]).size).toBe(50);
    expect(cellsOf([[ring(0, 0, 1000, 500), ring(200, 100, 400, 300)]]).size).toBe(46);
  });

  it('matches the real area of Huddinge and its reserves', () => {
    expect(cellsOf(boundary).size).toBeGreaterThan(13_900);
    expect(cellsOf(boundary).size).toBeLessThan(14_150);
    expect(reserves).toHaveLength(13);
    for (const { name, polygons, areaHa } of reserves) {
      const cells = cellsOf(polygons).size;
      expect(cells).toBeGreaterThan(0);
      // Tornberget continues outside the map sheet.
      if (name !== 'Tornberget') expect(Math.abs(cells - areaHa)).toBeLessThan(Math.max(5, areaHa * 0.05));
    }
  });
});

describe('explored share', () => {
  it('starts at zero, although the starting area is shown in 3D', () => {
    expect(NEW_GAME.starters.length).toBeGreaterThan(0);
    expect(explorationShare(boundary, NEW_GAME.places)).toBe(0);
  });

  it('counts every cell once, however often it is walked', () => {
    const once: Position[] = [at(50, 50)];
    const twice: Position[] = [at(50, 50), at(80, 50)];
    expect(exploredCells(once).size).toBeGreaterThan(0);
    expect(exploredCells([...twice, ...twice])).toEqual(exploredCells(twice));
    expect(countExplored(boundary, twice)).toBeGreaterThanOrEqual(countExplored(boundary, once));
  });

  it('is measured for each reserve on its own and reaches 100 %', () => {
    const places = walkAll(reserve('Gömsta äng').polygons);
    expect(explorationShare(reserve('Gömsta äng').polygons, places)).toBe(1);
    expect(explorationShare(reserve('Paradiset').polygons, places)).toBe(0);
    const total = explorationShare(boundary, places);
    expect(total).toBeGreaterThan(0);
    expect(total).toBeLessThan(0.01);
  });
});

describe('visited places', () => {
  it('saves a place only 25 m or more from the earlier ones', () => {
    const places: Position[] = [at(0, 0), at(100, 0)];
    expect(isNewPlace(fromScene({ x: 20, z: 0 }), places)).toBe(false);
    expect(isNewPlace(fromScene({ x: 50, z: 0 }), places)).toBe(true);
    expect(isNewPlace(fromScene({ x: 100, z: 26 }), places)).toBe(true);
    expect(isNewPlace(fromScene({ x: 0, z: 0 }), [])).toBe(true);
  });

  it('turns places into circles with the fog radius', () => {
    expect(toCircles([[17.9, 59.2]])).toEqual([{ lat: 59.2, lng: 17.9, radiusMeters: 80 }]);
  });
});

describe('play area', () => {
  const inside = (point: LatLng) => isInPlayArea(point, boundary, reserves);

  it('covers Huddinge with a margin, and all its reserves', () => {
    expect(inside({ lat: 59.2367, lng: 17.9819 })).toBe(true);
    for (const { center } of reserves) expect(inside(center)).toBe(true);
    // Tornberget is a Huddinge reserve on the other side of the border.
    expect(isPointInPolygons(reserve('Tornberget').center, boundary)).toBe(false);
  });

  it('leaves out Stockholm and the rest of the world', () => {
    expect(inside({ lat: 59.3293, lng: 18.0686 })).toBe(false);
    expect(inside({ lat: 37.42, lng: -122.08 })).toBe(false);
  });
});
