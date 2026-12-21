/**
 * K-samsök (kulturarvsdata.se): detailed history and photos for one monument.
 *
 * - The record itself is JSON-LD at `https://kulturarvsdata.se/raa/lamning/{id}`.
 *   Descriptions are typed there ("Beskrivning", "Terräng", "Tradition").
 * - Photos are separate records without coordinates. The ones in RAÄ's archive
 *   use the RAÄ number as label, so `itemLabel="Huddinge 73:1"` is an exact match.
 * - URIs are written with `http://`, which iOS and Android block; requests are
 *   always made over https.
 */
import type { Monument, MonumentHistory, MonumentImage } from '../../types/geo';
import { fetchJson } from './http';
import { asArray, KSAMSOK_ORIGIN, ksamsokSearch } from './ksamsokClient';

type JsonLdNode = Record<string, unknown>;

/** A JSON-LD record; all nodes are in one flat graph. */
export interface JsonLdRecord {
  '@graph': JsonLdNode[];
}

/** The parts of a photo record in the `presentation` schema that we use. */
export interface PresentationRecord {
  'pres:item': {
    'pres:description'?: string;
    'pres:image'?: PresentationImage | PresentationImage[];
  };
}

interface PresentationImage {
  'pres:byline'?: string;
  'pres:mediaLicenseUrl'?: string;
  'pres:src'?: PresentationSource | PresentationSource[];
}

interface PresentationSource {
  type: string;
  content: string;
}

/** Description types worth reading, in display order. */
const DESCRIPTION_TYPES = ['Beskrivning', 'Tradition', 'Terräng'];

/**
 * Periods and older centuries as written in RAÄ's descriptions. The explicit
 * letter classes replace `\b`, which does not see å, ä and ö as letters.
 */
const PERIOD =
  /(?<![a-zåäö])((?:(?:äldre|yngre|mellersta|tidig|sen)\s+)?(?:stenålder|bronsålder|järnålder|vikingatid|vendeltid|folkvandringstid|medeltid)|1[0-8]00-tal)(?:en|et|n|s)?(?![a-zåäö])/i;

const toHttps = (url: string): string => url.replace(/^http:/, 'https:');

/** Reads a literal such as `{"@value": "Fornborg", "@language": "sv"}`. */
function literal(node: JsonLdNode, property: string): string | null {
  const value = asArray(node[`ksam:${property}`])[0];
  if (typeof value === 'string') return value;
  const inner = (value as { '@value'?: unknown } | undefined)?.['@value'];
  return typeof inner === 'string' ? inner : null;
}

/** The full RAÄ descriptions of a record, unedited. */
export function parseDescriptions(record: JsonLdRecord): string[] {
  const nodes = record['@graph'].filter((node) => asArray(node['@type']).includes('ksam:ItemDescription'));
  return DESCRIPTION_TYPES.flatMap((type) =>
    nodes
      .filter((node) => literal(node, 'type') === type)
      .map((node) => literal(node, 'desc')?.trim() ?? '')
      .filter(Boolean),
  );
}

/** The first historical period that the descriptions mention, if any. */
export function findTimePeriod(descriptions: string[]): string | null {
  const period = PERIOD.exec(descriptions.join('\n'))?.[1]?.toLowerCase();
  return period ? period.charAt(0).toUpperCase() + period.slice(1) : null;
}

/** Photos of a presentation record; ones without a thumbnail are skipped. */
export function parseImages(record: PresentationRecord): MonumentImage[] {
  const item = record['pres:item'];
  return asArray(item['pres:image']).flatMap((image) => {
    const sources = asArray(image['pres:src']);
    const source = (type: string): string | null => {
      const url = sources.find((s) => s.type === type)?.content;
      return url ? toHttps(url) : null;
    };
    const thumbnailUrl = source('thumbnail');
    if (!thumbnailUrl) return [];
    return [
      {
        thumbnailUrl,
        imageUrl: source('highres') ?? source('lowres'),
        caption: item['pres:description']?.replace(/\s+/g, ' ').trim() || null,
        byline: image['pres:byline'] ?? null,
        licenseUrl: image['pres:mediaLicenseUrl'] ?? null,
      },
    ];
  });
}

/** Photos from RAÄ's archive that are labelled with the RAÄ number. */
async function fetchImages(raaNumber: string): Promise<MonumentImage[]> {
  const { records } = await ksamsokSearch<PresentationRecord>({
    query: `itemLabel="${raaNumber.replace(/["\\]/g, '')}" and thumbnailExists=j`,
    recordSchema: 'presentation',
    hitsPerPage: '10',
  });
  return records.flatMap(parseImages);
}

/** Fetches full descriptions, period and photos for a monument. */
export async function fetchMonumentHistory(
  monument: Pick<Monument, 'id' | 'uri' | 'raaNumber' | 'fornsokUrl'>,
): Promise<MonumentHistory> {
  const [record, images] = await Promise.all([
    fetchJson<JsonLdRecord>(`${KSAMSOK_ORIGIN}/raa/lamning/${monument.id}`),
    // Photos are a bonus; the text is still useful without them.
    monument.raaNumber ? fetchImages(monument.raaNumber).catch(() => []) : [],
  ]);
  const descriptions = parseDescriptions(record);
  return {
    uri: monument.uri,
    descriptions,
    timePeriod: findTimePeriod(descriptions),
    images,
    sourceUrl: monument.fornsokUrl,
  };
}
