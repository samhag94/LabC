/**
 * Hiking trails, lakes and the municipality outline from OpenStreetMap
 * (© OpenStreetMap contributors, ODbL).
 *
 * Naturvårdsverket only publishes a few short trails in southern Huddinge, so
 * the well-known ones (Huddingeleden, Sörmlandsleden, Gömmarrundan) come from
 * OpenStreetMap's route relations.
 */
import type { BBox, Lake, PolygonRings, Position, Trail } from '../../types/geo';
import {
  bboxIntersects,
  bboxOf,
  isPointInPolygon,
  labelPoint,
  polygonAreaHa,
  polylineLength,
  positionToLatLng,
  roundPosition,
  simplifyLine,
} from '../../utils/coordinates';
import {
  assertComplete,
  queryOverpass,
  type OverpassElement,
  type OverpassPoint,
  type OverpassResponse,
} from './overpass';

/** OpenStreetMap's relation for Huddinge kommun. */
const MUNICIPALITY_RELATION_ID = 398567;

/** Geometry is heavier than points, so the servers get more time. */
const GEOMETRY_TIMEOUT_MS = 25_000;

/** Detail that is invisible at the map's closest zoom is dropped. */
const TRAIL_TOLERANCE_M = 6;
const LAKE_TOLERANCE_M = 7;
const BOUNDARY_TOLERANCE_M = 15;

/** Smaller waters are ponds and pools. */
const MIN_LAKE_HA = 1.5;
/** Smaller islands are skerries that would not be visible. */
const MIN_ISLAND_HA = 0.4;

/** Routes that are not for walking, although they are tagged as such. */
const NOT_A_TRAIL = /discgolf/i;

const boxOf = ({ south, west, north, east }: BBox): string => `(${south},${west},${north},${east})`;

/** Marked trails run by the municipality, plus the long-distance trails. */
export function buildTrailQuery(bbox: BBox): string {
  const box = boxOf(bbox);
  return (
    '[out:json][timeout:25];(' +
    `relation["route"~"^(hiking|foot)$"]["operator"~"Huddinge",i]${box};` +
    `relation["route"="hiking"]["name"~"^(Sörmlandsleden|Huddingeleden|Kvarnsjöspångarna)"]${box};` +
    `);out geom${box};`
  );
}

export function buildLakeQuery(bbox: BBox): string {
  return `[out:json][timeout:25];wr["natural"="water"]["name"]["water"!~"^(river|stream|canal|ditch)$"]${boxOf(bbox)};out geom${boxOf(bbox)};`;
}

const toPosition = ({ lat, lon }: OverpassPoint): Position => [lon, lat];
const samePosition = (a: Position, b: Position): boolean => a[0] === b[0] && a[1] === b[1];

/** Splits a way where the server has clipped it, and drops lone points. */
function visibleSegments(geometry: (OverpassPoint | null)[] = []): Position[][] {
  const segments: Position[][] = [[]];
  for (const point of geometry) {
    if (point) segments[segments.length - 1]!.push(toPosition(point));
    else segments.push([]);
  }
  return segments.filter((segment) => segment.length > 1);
}

/**
 * Joins segments that share an end point into as few lines as possible.
 * OpenStreetMap splits lines wherever a tag changes, and in either direction.
 */
export function joinSegments(segments: Position[][]): Position[][] {
  const remaining = segments.map((segment) => [...segment]);
  const lines: Position[][] = [];
  while (remaining.length > 0) {
    let line = remaining.shift()!;
    let extended = true;
    while (extended && !(line.length > 2 && samePosition(line[0]!, line[line.length - 1]!))) {
      extended = false;
      for (let i = 0; i < remaining.length; i++) {
        const next = remaining[i]!;
        const [start, end] = [line[0]!, line[line.length - 1]!];
        const [nextStart, nextEnd] = [next[0]!, next[next.length - 1]!];
        if (samePosition(end, nextStart)) line = [...line, ...next.slice(1)];
        else if (samePosition(end, nextEnd)) line = [...line, ...next.reverse().slice(1)];
        else if (samePosition(start, nextEnd)) line = [...next, ...line.slice(1)];
        else if (samePosition(start, nextStart)) line = [...next.reverse(), ...line.slice(1)];
        else continue;
        remaining.splice(i, 1);
        extended = true;
        break;
      }
    }
    lines.push(line);
  }
  return lines;
}

const COLORS_SV: Record<string, string> = {
  yellow: 'Gul',
  green: 'Grön',
  orange: 'Orange',
  red: 'Röd',
  blue: 'Blå',
  black: 'Svart',
  white: 'Vit',
};

/** Trail colour from `osmc:symbol`, whose first part is the waymark colour. */
const markingOf = (tags: Record<string, string>): string | null =>
  COLORS_SV[tags['osmc:symbol']?.split(':')[0] ?? ''] ?? null;

/** "Huddingeleden (3)" and "Huddingeleden" are parts of the same trail. */
const trailName = (tags: Record<string, string>): string | null =>
  (tags['name:sv'] ?? tags.name)?.replace(/\s*\(\d+\)$/, '').trim() || null;

/** Converts route relations to trails, with sections of the same trail merged. */
export function parseOsmTrails(response: OverpassResponse): Trail[] {
  assertComplete(response);
  const trails = new Map<string, { element: OverpassElement; ways: Map<number, Position[][]> }>();
  for (const element of response.elements) {
    const name = trailName(element.tags ?? {});
    if (element.type !== 'relation' || !name || NOT_A_TRAIL.test(name)) continue;
    const trail = trails.get(name) ?? { element, ways: new Map<number, Position[][]>() };
    for (const member of element.members ?? []) {
      // A way that is walked twice is still drawn once.
      if (member.type === 'way') trail.ways.set(member.ref, visibleSegments(member.geometry));
    }
    if (element.tags?.['osmc:symbol'] && !trail.element.tags?.['osmc:symbol']) trail.element = element;
    trails.set(name, trail);
  }

  // Servers may answer in any order; a stable one avoids needless map rebuilds.
  const ordered = [...trails].sort(([, a], [, b]) => a.element.id - b.element.id);
  return ordered.flatMap(([name, { element, ways }]) => {
    const lines = joinSegments([...ways.values()].flat()).map((line) =>
      simplifyLine(line, TRAIL_TOLERANCE_M).map(roundPosition),
    );
    if (lines.length === 0) return [];
    const { tags = {} } = element;
    return {
      id: `osm:relation/${element.id}`,
      name,
      marking: markingOf(tags),
      description: tags['description:sv'] ?? tags.description ?? null,
      lines,
      lengthMeters: Math.round(lines.reduce((sum, line) => sum + polylineLength(line), 0)),
      source: 'openstreetmap' as const,
    };
  });
}

const isClosed = (line: Position[]): boolean =>
  line.length > 3 && samePosition(line[0]!, line[line.length - 1]!);

/** Position along the edge of the box, 0-4 clockwise from the north-west corner. */
function perimeterPosition([lng, lat]: Position, { west, south, east, north }: BBox): number {
  const x = Math.min(1, Math.max(0, (lng - west) / (east - west)));
  const y = Math.min(1, Math.max(0, (north - lat) / (north - south)));
  const nearest = Math.min(y, 1 - x, 1 - y, x);
  if (nearest === y) return x;
  if (nearest === 1 - x) return 1 + y;
  if (nearest === 1 - y) return 2 + (1 - x);
  return 3 + (1 - y);
}

/** Corners of the box that are passed when walking clockwise between two positions. */
function cornersBetween(from: number, to: number, { west, south, east, north }: BBox): Position[] {
  const corners: Position[] = [[west, north], [east, north], [east, south], [west, south]];
  const end = to < from ? to + 4 : to;
  const passed: Position[] = [];
  for (let corner = Math.floor(from) + 1; corner < end; corner++) passed.push(corners[corner % 4]!);
  return passed;
}

/**
 * Closes shorelines that the server has cut off at the edge of the box, as for
 * Drevviken and Mälaren, by following that edge from one line to the next.
 *
 * Going around the edge, water and land alternate at every shoreline. That
 * leaves two possible answers, and the islands tell which one is water.
 */
export function closeAlongBox(lines: Position[][], bbox: BBox, islands: Position[][] = []): Position[][] {
  const ends = lines
    .flatMap((line, index) => [
      { index, atEnd: false, at: perimeterPosition(line[0]!, bbox) },
      { index, atEnd: true, at: perimeterPosition(line[line.length - 1]!, bbox) },
    ])
    .sort((a, b) => a.at - b.at);
  if (ends.length === 0) return [];

  const candidate = (offset: 0 | 1): Position[][] => {
    // Edge stretches: from ends[i] clockwise to ends[i + 1] for every other i.
    const partner = new Map<number, { to: number; corners: Position[] }>();
    for (let i = offset; i < ends.length; i += 2) {
      const j = (i + 1) % ends.length;
      const corners = cornersBetween(ends[i]!.at, ends[j]!.at, bbox);
      partner.set(i, { to: j, corners });
      partner.set(j, { to: i, corners: [...corners].reverse() });
    }
    const rings: Position[][] = [];
    const used = new Set<number>();
    lines.forEach((_, first) => {
      if (used.has(first)) return;
      const ring: Position[] = [];
      let index = first;
      let reversed = false;
      while (!used.has(index)) {
        used.add(index);
        const line = lines[index]!;
        ring.push(...(reversed ? [...line].reverse() : line));
        const exit = ends.findIndex((end) => end.index === index && end.atEnd === !reversed);
        const { to, corners } = partner.get(exit)!;
        ring.push(...corners);
        index = ends[to]!.index;
        reversed = ends[to]!.atEnd;
      }
      ring.push(ring[0]!);
      rings.push(ring);
    });
    return rings;
  };

  const [a, b] = [candidate(0), candidate(1)];
  const islandsIn = (rings: Position[][]): number =>
    islands.filter((island) =>
      rings.some((ring) => isPointInPolygon(positionToLatLng(island[0]!), [ring])),
    ).length;
  const area = (rings: Position[][]): number =>
    rings.reduce((sum, ring) => sum + polygonAreaHa([ring]), 0);
  const difference = islandsIn(a) - islandsIn(b);
  // Without islands the smaller area is water: the box is mostly land.
  if (difference === 0) return area(a) <= area(b) ? a : b;
  return difference > 0 ? a : b;
}

/** Builds polygons from a closed way or from a multipolygon relation. */
function polygonsOf(element: OverpassElement, tolerance: number, bbox?: BBox): PolygonRings[] {
  const linesWith = (role: string): Position[][] => {
    const segments =
      element.type === 'way'
        ? role === 'outer'
          ? visibleSegments(element.geometry)
          : []
        : (element.members ?? [])
            .filter((member) => member.type === 'way' && (member.role || 'outer') === role)
            .flatMap((member) => visibleSegments(member.geometry));
    return joinSegments(segments);
  };
  const simplify = (rings: Position[][]): Position[][] =>
    rings.map((ring) => simplifyLine(ring, tolerance).map(roundPosition)).filter(isClosed);

  const inner = linesWith('inner').filter(isClosed);
  const outerLines = linesWith('outer');
  const closed = outerLines.filter(isClosed);
  const cut = outerLines.filter((line) => !isClosed(line));
  const outer = simplify([...closed, ...(bbox ? closeAlongBox(cut, bbox, inner) : [])]);
  const holes = simplify(inner).filter((hole) => polygonAreaHa([hole]) >= MIN_ISLAND_HA);
  return outer.map((ring) => [
    ring,
    ...holes.filter((hole) => isPointInPolygon(positionToLatLng(hole[0]!), [ring])),
  ]);
}

/** Converts named waters to lakes, largest first. Each name is kept once per place. */
export function parseLakes(response: OverpassResponse, bbox: BBox): Lake[] {
  assertComplete(response);
  return response.elements
    .flatMap((element): Lake[] => {
      const polygons = polygonsOf(element, LAKE_TOLERANCE_M, bbox);
      const areaHa = polygons.reduce((sum, polygon) => sum + polygonAreaHa(polygon), 0);
      const center = labelPoint(polygons);
      const name = element.tags?.['name:sv'] ?? element.tags?.name;
      if (!name || !center || areaHa < MIN_LAKE_HA) return [];
      const extent = bboxOf(polygons.flat(2));
      if (!extent || !bboxIntersects(extent, bbox)) return [];
      return [
        {
          id: `osm:${element.type}/${element.id}`,
          name,
          polygons,
          areaHa: Math.round(areaHa * 10) / 10,
          center,
        },
      ];
    })
    .sort((a, b) => b.areaHa - a.areaHa);
}

/** Outline of the municipality. Only used when capturing the bundled data. */
export function parseBoundary(response: OverpassResponse): PolygonRings[] {
  assertComplete(response);
  return response.elements.flatMap((element) => polygonsOf(element, BOUNDARY_TOLERANCE_M));
}

export function fetchOsmTrails(bbox: BBox): Promise<Trail[]> {
  return queryOverpass(buildTrailQuery(bbox), parseOsmTrails, {
    emptyMessage: 'gav inga leder',
    timeoutMs: GEOMETRY_TIMEOUT_MS,
  });
}

export function fetchLakes(bbox: BBox): Promise<Lake[]> {
  return queryOverpass(buildLakeQuery(bbox), (response) => parseLakes(response, bbox), {
    emptyMessage: 'gav inga sjöar',
    timeoutMs: GEOMETRY_TIMEOUT_MS,
  });
}

export function fetchBoundary(): Promise<PolygonRings[]> {
  return queryOverpass(
    `[out:json][timeout:25];relation(${MUNICIPALITY_RELATION_ID});out geom;`,
    parseBoundary,
    { emptyMessage: 'gav ingen kommungräns', timeoutMs: GEOMETRY_TIMEOUT_MS },
  );
}
