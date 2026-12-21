/**
 * Firepits from OpenStreetMap, and the Overpass API client that all datasets
 * from OpenStreetMap use (© OpenStreetMap contributors, ODbL).
 * Naturvårdsverket's facility dataset has no firepits in Huddinge, so this is
 * the app's firepit source. Trails and lakes are parsed in `osmGeometry.ts`.
 *
 * Verified quirks: requests without a proper User-Agent get 406, and a server
 * whose database is down answers 200 with an HTML error page.
 */
import type { BBox, Firepit } from '../../types/geo';
import { haversineDistance } from '../../utils/coordinates';
import { fetchJson } from './http';

/** Tried in order until one gives a usable answer. */
const ENDPOINTS = [
  'https://overpass-api.de/api/interpreter',
  'https://overpass.kumi.systems/api/interpreter',
  'https://overpass.private.coffee/api/interpreter',
];

/** Short, because the user is waiting while the servers are tried in turn. */
const SERVER_TIMEOUT_MS = 10_000;

/** The same site is often mapped both as a firepit and as a picnic site. */
const DUPLICATE_DISTANCE_M = 15;

export interface OverpassPoint {
  lat: number;
  lon: number;
}

export interface OverpassMember {
  type: 'node' | 'way' | 'relation';
  ref: number;
  role: string;
  geometry?: (OverpassPoint | null)[];
}

export interface OverpassElement {
  type: 'node' | 'way' | 'relation';
  id: number;
  lat?: number;
  lon?: number;
  center?: { lat: number; lon: number };
  /** Way geometry from `out geom`. Points outside a clipping box are null. */
  geometry?: (OverpassPoint | null)[];
  members?: OverpassMember[];
  tags?: Record<string, string>;
}

export interface OverpassResponse {
  elements: OverpassElement[];
  /** Set when the query timed out or ran out of memory. */
  remark?: string;
}

/** Overpass QL for everything tagged as a place with a fire. */
export function buildFirepitQuery({ south, west, north, east }: BBox): string {
  const box = `(${south},${west},${north},${east})`;
  return `[out:json][timeout:10];(nwr["leisure"="firepit"]${box};nwr["fireplace"="yes"]${box};);out center tags;`;
}

const isPublic = (tags: Record<string, string>): boolean =>
  !['private', 'no', 'customers'].includes(tags.access ?? '') &&
  // A building with a fireplace and no public function is probably a home.
  !(tags.building && !tags.leisure && !tags.tourism && !tags.amenity);

function describe(tags: Record<string, string>): string | null {
  const parts = [
    tags['description:sv'] ?? tags.description,
    tags.shelter_type === 'lean_to' ? 'Vindskydd finns.' : undefined,
    tags.wood_provided === 'yes' ? 'Ved brukar finnas.' : undefined,
    tags.wood_provided === 'no' ? 'Ta med egen ved.' : undefined,
    tags.operator ? `Sköts av ${tags.operator}.` : undefined,
  ].filter(Boolean);
  return parts.length > 0 ? parts.join(' ') : null;
}

/** Converts Overpass elements to unique, publicly accessible firepits. */
export function parseFirepits(response: OverpassResponse): Firepit[] {
  assertComplete(response);
  const firepits: Firepit[] = [];
  // Proper firepits first, so that they win over duplicates.
  const elements = [...response.elements].sort(
    (a, b) => Number(b.tags?.leisure === 'firepit') - Number(a.tags?.leisure === 'firepit'),
  );
  for (const { type, id, lat, lon, center, tags = {} } of elements) {
    const location = { lat: lat ?? center?.lat ?? NaN, lng: lon ?? center?.lon ?? NaN };
    if (Number.isNaN(location.lat) || Number.isNaN(location.lng) || !isPublic(tags)) continue;
    const hasShelter = tags.amenity === 'shelter' || tags.shelter === 'yes';
    const duplicate = firepits.find((f) => haversineDistance(f.location, location) < DUPLICATE_DISTANCE_M);
    if (duplicate) {
      duplicate.hasShelter ||= hasShelter;
      duplicate.description ??= describe(tags);
      continue;
    }
    firepits.push({
      id: `osm:${type}/${id}`,
      name: tags['name:sv'] ?? tags.name ?? (hasShelter ? 'Eldplats med vindskydd' : 'Eldplats'),
      location,
      description: describe(tags),
      hasShelter,
      source: 'openstreetmap',
    });
  }
  return firepits;
}

/** Throws if the server gave up half-way, so that partial data is never cached. */
export function assertComplete(response: OverpassResponse): void {
  if (!Array.isArray(response.elements)) throw new Error('Overpass-svaret saknar element');
  if (response.remark?.includes('error')) throw new Error(`Overpass: ${response.remark}`);
}

/** The last request that was started; see `queryOverpass`. */
let queue: Promise<unknown> = Promise.resolve();

/**
 * Runs a query and parses the answer, moving on to the next mirror if a server
 * fails or finds nothing. Queries run one at a time, because the public servers
 * only allow a couple of simultaneous requests per user.
 */
export function queryOverpass<T>(
  query: string,
  parse: (response: OverpassResponse) => T[],
  options: { emptyMessage: string; timeoutMs?: number },
): Promise<T[]> {
  const run = async (): Promise<T[]> => {
    const errors: string[] = [];
    for (const endpoint of ENDPOINTS) {
      try {
        const items = parse(
          await fetchJson<OverpassResponse>(endpoint, {
            method: 'POST',
            headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
            body: `data=${encodeURIComponent(query)}`,
            timeoutMs: options.timeoutMs ?? SERVER_TIMEOUT_MS,
          }),
        );
        if (items.length > 0) return items;
        errors.push(`${new URL(endpoint).host} ${options.emptyMessage}`);
      } catch (error) {
        errors.push(error instanceof Error ? error.message : String(error));
      }
    }
    throw new Error(errors.join('; '));
  };
  const result = queue.then(run);
  queue = result.catch(() => undefined);
  return result;
}

/** Fetches firepits inside the box. */
export function fetchFirepits(bbox: BBox): Promise<Firepit[]> {
  return queryOverpass(buildFirepitQuery(bbox), parseFirepits, {
    emptyMessage: 'gav inga eldplatser',
  });
}
