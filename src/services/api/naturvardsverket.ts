/**
 * Naturvårdsverket: nature reserves (Naturvårdsregistret v3) and trails
 * (Friluftsliv v2). Both return geometry as WKT in SWEREF99 TM (EPSG:3006),
 * which is converted to WGS84 here.
 *
 * Verified quirks:
 * - No endpoint filters on position. NVR filters on municipality code.
 * - NVR ignores `skyddstypnamn`, so the type is filtered in the client.
 * - `areaHa` is unreliable: 0 for most reserves, and 2546 for Gömmaren whose
 *   geometry is 758 ha. The area is therefore computed from the geometry.
 * - Friluftsliv returns at most 100 rows and has no geographic filter at all.
 *   The Huddinge trail ids are therefore found in advance by
 *   `scripts/discover-friluftsliv.ts`; the app fetches those trails live.
 * - Trail geometry belongs to the sections (`ledstrackadid`), not the trail.
 *   Asking for the WKT of a trail id gives 204 No Content.
 * - `/wkt` answers 406 if the Accept header is `application/json`.
 */
import type { BBox, NatureReserve, Trail } from '../../types/geo';
import {
  bboxIntersects,
  bboxOf,
  labelPoint,
  polygonAreaHa,
  polylineLength,
  roundPosition,
  simplifyLine,
} from '../../utils/coordinates';
import { parseWktLines, parseWktPolygons } from '../../utils/wkt';
import { fetchJson, fetchText, mapLimit } from './http';

const NVR_URL = 'https://geodata.naturvardsverket.se/naturvardsregistret/rest/v3';
export const FRILUFTSLIV_URL = 'https://geodata.naturvardsverket.se/friluftsliv/rest/v2';
/** Simultaneous requests; keeps us polite towards the public service. */
const CONCURRENCY = 6;
/** Geometry detail that is invisible at map scale is removed. */
const SIMPLIFY_TOLERANCE_M = 4;

/** An area as returned by `/omrade/nolinks`. */
export interface NvrArea {
  id: string;
  namn: string;
  skyddstyp: string;
  beslutsstatus: string;
  kommunerAsText: string | null;
  forvaltare: string | null;
  areaHa: number | null;
  /** Epoch milliseconds. */
  ursprBeslutsdatum: number | null;
}

/** A purpose as returned by `/omrade/{id}/{status}/syften`. */
export interface NvrPurpose {
  namn: string;
  beskrivning: string | null;
}

/** A trail as returned by `/led/nolinks`. */
export interface FriluftslivTrail {
  did: number;
  ledNamn: string | null;
  ledmarkering: string | null;
  beskrivning: string | null;
}

const joinSwedish = (items: string[]): string =>
  items.length < 2 ? items.join('') : `${items.slice(0, -1).join(', ')} och ${items.at(-1)}`;

const lowerFirst = (text: string): string => text.charAt(0).toLowerCase() + text.slice(1);

/** Turns the registered purposes into a short Swedish paragraph. */
export function describeReserve(name: string, areaHa: number, purposes: NvrPurpose[]): string {
  const size = areaHa < 10 ? areaHa.toFixed(1).replace('.', ',') : String(Math.round(areaHa));
  const goals = [...new Set(purposes.map((p) => lowerFirst(p.namn)))];
  const values = [...new Set(purposes.flatMap((p) => (p.beskrivning ? [lowerFirst(p.beskrivning)] : [])))]
    .filter((value) => !goals.includes(value));
  return [
    `${name} är ett naturreservat på cirka ${size} hektar.`,
    goals.length > 0 ? `Syftet är att ${joinSwedish(goals)}.` : '',
    values.length > 0 ? `Utpekade värden: ${values.join('; ')}.` : '',
  ]
    .filter(Boolean)
    .join(' ');
}

/** Combines register data, WKT geometry and purposes into a reserve. */
export function parseReserve(area: NvrArea, wkt: string, purposes: NvrPurpose[]): NatureReserve {
  const exact = parseWktPolygons(wkt);
  const center = labelPoint(exact);
  if (!center) throw new Error(`${area.namn} saknar geometri`);
  const computedArea = exact.reduce((sum, polygon) => sum + polygonAreaHa(polygon), 0);
  const areaHa = Math.round(computedArea * 10) / 10;
  return {
    id: area.id,
    name: area.namn,
    polygons: exact.map((rings) =>
      rings
        .map((ring) => simplifyLine(ring, SIMPLIFY_TOLERANCE_M).map(roundPosition))
        .filter((ring) => ring.length >= 4),
    ).filter((rings) => rings.length > 0),
    areaHa,
    center,
    municipalities: area.kommunerAsText?.split(',').map((name) => name.trim()) ?? [],
    manager: area.forvaltare,
    protectedSince:
      area.ursprBeslutsdatum === null ? null : new Date(area.ursprBeslutsdatum).toISOString().slice(0, 10),
    description: describeReserve(area.namn, areaHa, purposes),
    url: `https://skyddadnatur.naturvardsverket.se/?nvrid=${area.id}`,
  };
}

/** Fetches all current nature reserves in a municipality. */
export async function fetchNatureReserves(municipalityCode: string): Promise<NatureReserve[]> {
  const areas = await fetchJson<NvrArea[]>(
    `${NVR_URL}/omrade/nolinks?kommun=${municipalityCode}&limit=500`,
  );
  const reserves = areas.filter(
    (area) => area.skyddstyp === 'Naturreservat' && area.beslutsstatus === 'Gällande',
  );
  return mapLimit(reserves, CONCURRENCY, async (area) => {
    const base = `${NVR_URL}/omrade/${area.id}/${encodeURIComponent(area.beslutsstatus)}`;
    const [wkt, purposes] = await Promise.all([
      fetchText(`${base}/wkt`),
      // The purposes only enrich the text, so the reserve is kept without them.
      fetchJson<NvrPurpose[]>(`${base}/syften`).catch(() => []),
    ]);
    return parseReserve(area, wkt, purposes);
  });
}

/**
 * Combines a trail with the WKT of its sections. Sections outside `bbox` are
 * dropped; returns null if nothing of the trail is left.
 */
export function parseTrail(trail: FriluftslivTrail, sectionWkts: string[], bbox: BBox): Trail | null {
  const lines = sectionWkts
    .filter((wkt) => wkt.trim() !== '')
    .flatMap(parseWktLines)
    .filter((line) => {
      const box = bboxOf(line);
      return box !== null && bboxIntersects(box, bbox);
    });
  if (lines.length === 0) return null;
  const marking = trail.ledmarkering?.trim() || null;
  return {
    id: String(trail.did),
    name: trail.ledNamn?.trim() || (marking ? `Led med markering: ${lowerFirst(marking)}` : 'Namnlös led'),
    marking,
    description: trail.beskrivning?.trim() || null,
    lines: lines.map((line) => simplifyLine(line, SIMPLIFY_TOLERANCE_M).map(roundPosition)),
    lengthMeters: Math.round(lines.reduce((sum, line) => sum + polylineLength(line), 0)),
    source: 'naturvardsverket',
  };
}

/** Fetches the given trails with the geometry that falls inside `bbox`. */
export async function fetchTrails(trailIds: readonly number[], bbox: BBox): Promise<Trail[]> {
  const loaded = await mapLimit(trailIds, 3, async (did) => {
    const [[trail], sections] = await Promise.all([
      fetchJson<FriluftslivTrail[]>(`${FRILUFTSLIV_URL}/led/nolinks?did=${did}`),
      fetchJson<{ ledstrackadid: number }[]>(`${FRILUFTSLIV_URL}/led/${did}/Led_ledstracka`),
    ]);
    // A trail that has been withdrawn since the discovery script ran.
    if (!trail) return null;
    const wkts = await mapLimit(sections, 3, (s) =>
      fetchText(`${FRILUFTSLIV_URL}/led/${s.ledstrackadid}/wkt`),
    );
    return parseTrail(trail, wkts, bbox);
  });
  return loaded.filter((trail) => trail !== null);
}
