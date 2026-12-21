import { HUDDINGE_BBOX, HUDDINGE_CENTER } from '../constants/huddinge';
import type { PolygonRings, Position } from '../types/geo';
import {
  bboxIntersects,
  bboxOf,
  haversineDistance,
  isInBBox,
  isPointInPolygon,
  isPointInPolygons,
  labelPoint,
  polygonAreaHa,
  polylineLength,
  simplifyLine,
  sweref99tmToWgs84,
} from '../utils/coordinates';
import { parseWktLines, parseWktPolygons } from '../utils/wkt';

const square: PolygonRings = [[[0, 0], [10, 0], [10, 10], [0, 10], [0, 0]]];
const squareWithHole: PolygonRings = [...square, [[4, 4], [6, 4], [6, 6], [4, 6], [4, 4]]];

describe('sweref99tmToWgs84', () => {
  // Reference values computed with pyproj (EPSG:3006 -> EPSG:4326).
  it.each([
    [664255.012, 6570263.323, 17.879572021, 59.239449183],
    [674217.607, 6563415.228, 18.04846537, 59.174059059],
    [500000, 6500000, 15, 58.640296941],
    [270000, 6150000, 11.363531542, 55.442064157],
    [900000, 7500000, 24.334967301, 67.3450174],
  ])('converts %d, %d like PROJ', (easting, northing, lng, lat) => {
    const [actualLng, actualLat] = sweref99tmToWgs84(easting, northing);
    expect(actualLng).toBeCloseTo(lng, 7);
    expect(actualLat).toBeCloseTo(lat, 7);
  });
});

describe('haversineDistance', () => {
  it('is zero for the same point and symmetric', () => {
    const other = { lat: 59.3293, lng: 18.0686 };
    expect(haversineDistance(HUDDINGE_CENTER, HUDDINGE_CENTER)).toBe(0);
    expect(haversineDistance(HUDDINGE_CENTER, other)).toBeCloseTo(haversineDistance(other, HUDDINGE_CENTER), 6);
  });

  it('gives 111.2 km for one degree of latitude', () => {
    expect(haversineDistance({ lat: 59, lng: 18 }, { lat: 60, lng: 18 })).toBeCloseTo(111_195, -1);
  });

  it('sums the parts of a polyline', () => {
    const line: Position[] = [[18, 59], [18, 59.01], [18, 59.02]];
    expect(polylineLength(line)).toBeCloseTo(2 * 1111.95, 0);
    expect(polylineLength([[18, 59]])).toBe(0);
  });
});

describe('bounding boxes', () => {
  it('contains the centre of Huddinge but not Uppsala', () => {
    expect(isInBBox(HUDDINGE_CENTER, HUDDINGE_BBOX)).toBe(true);
    expect(isInBBox({ lat: 59.858, lng: 17.639 }, HUDDINGE_BBOX)).toBe(false);
  });

  it('computes boxes and overlaps', () => {
    expect(bboxOf([])).toBeNull();
    const box = bboxOf([[1, 5], [3, 2]])!;
    expect(box).toEqual({ west: 1, south: 2, east: 3, north: 5 });
    expect(bboxIntersects(box, { west: 3, south: 5, east: 9, north: 9 })).toBe(true);
    expect(bboxIntersects(box, { west: 4, south: 2, east: 9, north: 9 })).toBe(false);
  });
});

describe('polygons', () => {
  it('respects holes', () => {
    expect(isPointInPolygon({ lat: 2, lng: 2 }, squareWithHole)).toBe(true);
    expect(isPointInPolygon({ lat: 5, lng: 5 }, squareWithHole)).toBe(false);
    expect(isPointInPolygon({ lat: 11, lng: 5 }, squareWithHole)).toBe(false);
    expect(isPointInPolygons({ lat: 5, lng: 5 }, [squareWithHole, square])).toBe(true);
    expect(isPointInPolygon({ lat: 5, lng: 5 }, [])).toBe(false);
  });

  it('computes the area in hectares, minus holes', () => {
    const cell = (size: number): Position[] => [[18, 59], [18 + size, 59], [18 + size, 59 + size], [18, 59 + size], [18, 59]];
    const full = polygonAreaHa([cell(0.01)]);
    // 0.01 degrees is 1112 m north-south and 573 m east-west at 59 degrees north.
    expect(full).toBeCloseTo(63.7, 0);
    expect(polygonAreaHa([cell(0.01), cell(0.005)])).toBeCloseTo(full * 0.75, 1);
  });

  it('places the label inside concave shapes', () => {
    // A "U" whose centroid is in the gap.
    const u: PolygonRings = [[[0, 0], [9, 0], [9, 9], [8, 9], [8, 1], [1, 1], [1, 9], [0, 9], [0, 0]]];
    expect(isPointInPolygon(labelPoint([u])!, u)).toBe(true);
    expect(labelPoint([])).toBeNull();
  });
});

describe('simplifyLine', () => {
  it('drops points within the tolerance and keeps real corners', () => {
    const line: Position[] = [[18, 59], [18.001, 59.000001], [18.002, 59], [18.002, 59.002]];
    expect(simplifyLine(line, 4)).toEqual([line[0], line[2], line[3]]);
  });

  it('keeps closed rings closed', () => {
    const ring: Position[] = [[18, 59], [18.01, 59], [18.01, 59.01], [18, 59.01], [18, 59]];
    expect(simplifyLine(ring, 4)).toEqual(ring);
  });
});

describe('WKT', () => {
  it('reads every geometry type used by Naturvårdsverket', () => {
    expect(parseWktLines('LINESTRING ( 500000 6500000, 500010.5 6500000)')).toHaveLength(1);
    expect(parseWktLines('MULTILINESTRING ((500000 6500000, 500010 6500000),(500020 6500000, 500030 6500000))')).toHaveLength(2);
    const polygons = parseWktPolygons(
      'MULTIPOLYGON ((( 500000 6500000, 500100 6500000, 500100 6500100, 500000 6500000),( 500050 6500010, 500060 6500010, 500060 6500020, 500050 6500010)),((600000 6500000, 600100 6500000, 600100 6500100, 600000 6500000)))',
    );
    expect(polygons.map((rings) => rings.length)).toEqual([2, 1]);
    expect(polygons[0]![0]![0]![0]).toBeCloseTo(15, 9);
  });

  it('handles empty geometry and rejects unexpected types', () => {
    expect(parseWktPolygons('POLYGON EMPTY')).toEqual([]);
    expect(() => parseWktPolygons('POINT (1 2)')).toThrow('Oväntad WKT-typ');
    expect(() => parseWktLines('')).toThrow('Oväntad WKT-typ');
  });
});
