/** Minimal WKT reader for the geometry types Naturvårdsverket returns. */
import type { PolygonRings, Position } from '../types/geo';
import { sweref99tmToWgs84 } from './coordinates';

type Nested = Position | Nested[];

/** Parses the coordinate part of a WKT string into nested arrays, as WGS84. */
function parseCoordinates(wkt: string): Nested[] {
  // "((1 2, 3 4))" -> [[[1,2],[3,4]]]; ordinates beyond x and y (Z/M) are dropped.
  const json = wkt
    .slice(wkt.indexOf('('))
    .replace(/(-?\d[\d.eE+-]*)\s+(-?\d[\d.eE+-]*)(?:\s+-?\d[\d.eE+-]*)*/g, '[$1,$2]')
    .replace(/\(/g, '[')
    .replace(/\)/g, ']');
  const project = (node: Nested): Nested =>
    typeof node[0] === 'number'
      ? sweref99tmToWgs84(node[0], node[1] as number)
      : (node as Nested[]).map(project);
  return (JSON.parse(json) as Nested[]).map(project);
}

const typeOf = (wkt: string): string => /^\s*([A-Z]+)/i.exec(wkt)?.[1]?.toUpperCase() ?? '';

/** Reads a SWEREF99 TM `POLYGON` or `MULTIPOLYGON` as WGS84 polygons. */
export function parseWktPolygons(wkt: string): PolygonRings[] {
  if (/\bEMPTY\b/i.test(wkt)) return [];
  switch (typeOf(wkt)) {
    case 'POLYGON':
      return [parseCoordinates(wkt) as PolygonRings];
    case 'MULTIPOLYGON':
      return parseCoordinates(wkt) as unknown as PolygonRings[];
    default:
      throw new Error(`Oväntad WKT-typ: ${wkt.slice(0, 40)}`);
  }
}

/** Reads a SWEREF99 TM `LINESTRING` or `MULTILINESTRING` as WGS84 lines. */
export function parseWktLines(wkt: string): Position[][] {
  if (/\bEMPTY\b/i.test(wkt)) return [];
  switch (typeOf(wkt)) {
    case 'LINESTRING':
      return [parseCoordinates(wkt) as Position[]];
    case 'MULTILINESTRING':
      return parseCoordinates(wkt) as Position[][];
    default:
      throw new Error(`Oväntad WKT-typ: ${wkt.slice(0, 40)}`);
  }
}
