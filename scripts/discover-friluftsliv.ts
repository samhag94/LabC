/**
 * Finds the Friluftsliv trails and firepits that touch the Huddinge box.
 *
 * The API has no geographic filter and returns at most 100 rows, but `id` is a
 * prefix filter. The catalogue is walked by prefix, and one section per trail
 * is looked up first so that distant trails cost a single request.
 * Run with `npm run discover-friluftsliv`; it makes about 6 500 small requests.
 */
import { HUDDINGE_BBOX, HUDDINGE_CENTER, HUDDINGE_TRAIL_IDS } from '../src/constants/huddinge';
import { fetchJson, fetchText, mapLimit } from '../src/services/api/http';
import { FRILUFTSLIV_URL } from '../src/services/api/naturvardsverket';
import type { BBox } from '../src/types/geo';
import {
  bboxIntersects,
  bboxOf,
  haversineDistance,
  isInBBox,
  sweref99tmToWgs84,
} from '../src/utils/coordinates';

const CONCURRENCY = 8;
/** Trails that start further away than this are only checked if they are long. */
const NEARBY_METERS = 60_000;
const LONG_TRAIL_SECTIONS = 40;

async function listAll<T>(resource: string, filter = ''): Promise<T[]> {
  const result: T[] = [];
  let prefixes = ['30'];
  while (prefixes.length > 0) {
    const pages = await mapLimit(prefixes, CONCURRENCY, async (prefix) => ({
      prefix,
      rows: await fetchJson<T[]>(`${FRILUFTSLIV_URL}/${resource}/nolinks?limit=100&id=${prefix}${filter}`),
    }));
    prefixes = pages.flatMap(({ prefix, rows }) => {
      if (rows.length >= 100) return [...'0123456789'].map((digit) => prefix + digit);
      result.push(...rows);
      return [];
    });
  }
  return result;
}

/** WGS84 box of any WKT geometry, or null for an empty (204) answer. */
async function lookupBox(path: string): Promise<BBox | null> {
  const wkt = await fetchText(`${FRILUFTSLIV_URL}/${path}`);
  const pairs = [...wkt.matchAll(/(\d+(?:\.\d+)?) (\d+(?:\.\d+)?)/g)];
  return bboxOf(pairs.map((pair) => sweref99tmToWgs84(Number(pair[1]), Number(pair[2]))));
}

async function discoverTrails(): Promise<void> {
  const trails = await listAll<{ did: number; ledNamn: string | null }>('led');
  const hits = await mapLimit(trails, CONCURRENCY, async (trail) => {
    const sections = await fetchJson<{ ledstrackadid: number }[]>(
      `${FRILUFTSLIV_URL}/led/${trail.did}/Led_ledstracka`,
    );
    if (!sections[0]) return null;
    const boxOf = (s: { ledstrackadid: number }) => lookupBox(`led/${s.ledstrackadid}/extentAsWkt`);
    const first = await boxOf(sections[0]);
    if (first && bboxIntersects(first, HUDDINGE_BBOX)) return trail;
    const isFar =
      first && haversineDistance({ lat: first.south, lng: first.west }, HUDDINGE_CENTER) > NEARBY_METERS;
    if (isFar && sections.length <= LONG_TRAIL_SECTIONS) return null;
    for (const section of sections.slice(1)) {
      const box = await boxOf(section);
      if (box && bboxIntersects(box, HUDDINGE_BBOX)) return trail;
    }
    return null;
  });
  const found = hits.filter((trail) => trail !== null).sort((a, b) => a.did - b.did);
  console.log(`Leder: ${found.length} av ${trails.length} i Huddinge`);
  found.forEach((trail) => console.log(`  ${trail.did} ${trail.ledNamn ?? '(namnlös)'}`));
  const same = found.map((trail) => trail.did).join() === HUDDINGE_TRAIL_IDS.join();
  console.log(same ? 'HUDDINGE_TRAIL_IDS är aktuell' : 'Uppdatera HUDDINGE_TRAIL_IDS!');
}

async function discoverFirepits(): Promise<void> {
  const firepits = await listAll<{ did: number }>('anordning', '&typ=Eldstad');
  const boxes = await mapLimit(firepits, CONCURRENCY, ({ did }) => lookupBox(`anordning/${did}/wkt`));
  const hits = boxes.filter((b) => b && isInBBox({ lat: b.south, lng: b.west }, HUDDINGE_BBOX));
  console.log(`Eldstäder: ${hits.length} av ${firepits.length} i Huddinge`);
}

discoverTrails()
  .then(discoverFirepits)
  .catch((error: unknown) => {
    console.error(error);
    process.exitCode = 1;
  });
