/**
 * RAÄ ancient monuments ("lämningar" in Kulturmiljöregistret / Fornsök).
 *
 * RAÄ's own WFS (pub.raa.se/visning/lamningar_v1/wfs) answers "Service WFS is
 * disabled", so the register is read through its `kmr_lamningar` service in
 * K-samsök, RAÄ's open API. The default JSON-LD is over 4 MB per 500 records,
 * so two compact views of the same search are joined on URI instead:
 * - `recordSchema=xml` with a `fields` list: numbers, assessment, WGS84 position.
 * - `recordSchema=presentation`: the description proper. (In the first view all
 *   descriptions, terrain notes and references are one unlabelled list.)
 * Pages hold at most 500 records.
 */
import type { Monument } from '../../types/geo';
import { asArray, ksamsokSearch } from './ksamsokClient';

const PAGE_SIZE = 500;
const FIELDS = 'itemLabel,itemName,itemNumber,itemSpecification,url,lon,lat';
const SHORT_DESCRIPTION_LENGTH = 240;

/** One record: a flat list of name/value pairs where names can repeat. */
export interface KsamsokFieldRecord {
  field: { name: string; content: string | number } | { name: string; content: string | number }[];
}

/** One record in the `presentation` view. */
export interface KsamsokPresentationRecord {
  'pres:item': { 'pres:entityUri': string; 'pres:description'?: string };
}

/** Values of "Antikvarisk bedömning" in the unlabelled `itemSpecification` list. */
const ASSESSMENTS = new Set([
  'Fornlämning',
  'Möjlig fornlämning',
  'Övrig kulturhistorisk lämning',
  'Ingen antikvarisk bedömning',
  'Ej kulturhistorisk lämning',
]);

/** Records that are withdrawn, merged into others or not cultural remains. */
const EXCLUDED = new Set([
  'Ej kulturhistorisk lämning',
  'Utgår på grund av felregistrering',
  'Överförd till annan lämning',
]);

/** Standard disclaimer, sometimes preceded by the inventory's stray "T". */
const DISCLAIMER = /\s*(\bT\s+)?Beskrivningen är inte kvalitetssäkrad\.[\s\S]*$/;

/** Collapses whitespace, removes the disclaimer and cuts at a word boundary. */
export function shorten(text: string, maxLength = SHORT_DESCRIPTION_LENGTH): string {
  const clean = text.replace(DISCLAIMER, '').replace(/\s+/g, ' ').trim();
  if (clean.length <= maxLength) return clean;
  return `${clean.slice(0, clean.lastIndexOf(' ', maxLength - 1)).replace(/[\s,;.]+$/, '')}…`;
}

/** Six decimals is about 0.1 m, far more than the register's precision. */
const roundDegrees = (value: number): number => Math.round(value * 1e6) / 1e6;

/** Converts one record, or returns null if it should not be on the map. */
export function parseMonument(record: KsamsokFieldRecord, description = ''): Monument | null {
  const fields = asArray(record.field);
  const all = (name: string): string[] =>
    fields.filter((f) => f.name === name).map((f) => String(f.content).trim());

  const uri = all('itemId')[0];
  const lat = Number.parseFloat(all('lat')[0] ?? '');
  const lng = Number.parseFloat(all('lon')[0] ?? '');
  const label = all('itemLabel')[0];
  const type = all('itemName')[0] ?? label;
  const specifications = all('itemSpecification');
  if (!uri || !label || !type || Number.isNaN(lat) || Number.isNaN(lng)) return null;
  if (specifications.some((s) => EXCLUDED.has(s))) return null;

  const numbers = all('itemNumber');
  const id = uri.slice(uri.lastIndexOf('/') + 1);
  // Labels look like "Vårdkasen, Vårdkase" when the remain has its own name.
  const ownName = label.endsWith(`, ${type}`) ? label.slice(0, -type.length - 2) : '';

  return {
    id,
    lamningNumber: numbers.find((n) => /^L\d{4}:/.test(n)) ?? null,
    raaNumber: numbers.find((n) => !/^L\d{4}:/.test(n)) ?? null,
    name: ownName || type,
    type,
    assessment: specifications.find((s) => ASSESSMENTS.has(s)) ?? null,
    location: { lat: roundDegrees(lat), lng: roundDegrees(lng) },
    shortDescription: shorten(description),
    uri,
    fornsokUrl: all('url')[0] ?? `https://app.raa.se/open/fornsok/lamning/${id}`,
  };
}

/** Joins the two views of the register on URI. */
export function parseMonuments(
  records: KsamsokFieldRecord[],
  presentations: KsamsokPresentationRecord[],
): Monument[] {
  const descriptions = new Map(
    presentations.map(({ 'pres:item': item }) => [item['pres:entityUri'], item['pres:description']]),
  );
  const monuments = records
    .map((record) => {
      const uri = asArray(record.field).find((f) => f.name === 'itemId')?.content;
      return parseMonument(record, descriptions.get(String(uri)));
    })
    .filter((monument) => monument !== null);
  // Hits are sorted by relevance, so a record can appear on two pages.
  return [...new Map(monuments.map((monument) => [monument.id, monument])).values()];
}

/** Runs a search page by page and returns every record. */
async function searchAll<R>(params: Record<string, string>): Promise<R[]> {
  const page = (startRecord: number) =>
    ksamsokSearch<R>({ ...params, hitsPerPage: String(PAGE_SIZE), startRecord: String(startRecord) });
  const first = await page(1);
  const starts: number[] = [];
  for (let start = PAGE_SIZE + 1; start <= first.total; start += PAGE_SIZE) starts.push(start);
  const rest = await Promise.all(starts.map(page));
  return [first, ...rest].flatMap((result) => result.records);
}

/** Fetches every remain in a municipality. */
export async function fetchMonuments(municipalityName: string): Promise<Monument[]> {
  const query = `itemType="Kulturlämning" and serviceName=kmr_lamningar and municipalityName="${municipalityName}"`;
  const [records, presentations] = await Promise.all([
    searchAll<KsamsokFieldRecord>({ query, recordSchema: 'xml', fields: FIELDS }),
    searchAll<KsamsokPresentationRecord>({ query, recordSchema: 'presentation' }),
  ]);
  return parseMonuments(records, presentations);
}
