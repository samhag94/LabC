/**
 * Captures the bundled fallback data in `src/data/fallback/` from the live
 * APIs, using the same clients as the app. Run with `npm run fetch-fallback`,
 * or add dataset names to update only those: `npm run fetch-fallback -- firepits`.
 */
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  HUDDINGE_BBOX,
  HUDDINGE_CENTER,
  HUDDINGE_MUNICIPALITY_CODE,
  HUDDINGE_MUNICIPALITY_NAME,
  HUDDINGE_TRAIL_IDS,
} from '../src/constants/huddinge';
import { fetchNatureReserves, fetchTrails } from '../src/services/api/naturvardsverket';
import { fetchBoundary, fetchLakes, fetchOsmTrails } from '../src/services/api/osmGeometry';
import { fetchFirepits } from '../src/services/api/overpass';
import { fetchMonuments } from '../src/services/api/raa';
import { fetchForecast } from '../src/services/api/smhi';

const OUTPUT_DIR = join(__dirname, '..', 'src', 'data', 'fallback');

const DATASETS: Record<string, () => Promise<unknown[]>> = {
  weather: () => fetchForecast(HUDDINGE_CENTER),
  reserves: () => fetchNatureReserves(HUDDINGE_MUNICIPALITY_CODE),
  trails: () => fetchTrails(HUDDINGE_TRAIL_IDS, HUDDINGE_BBOX),
  monuments: () => fetchMonuments(HUDDINGE_MUNICIPALITY_NAME),
  firepits: () => fetchFirepits(HUDDINGE_BBOX),
  osmTrails: () => fetchOsmTrails(HUDDINGE_BBOX),
  lakes: () => fetchLakes(HUDDINGE_BBOX),
  boundary: () => fetchBoundary(),
};

/** One element per line: compact, but still possible to review in a diff. */
function serialize(data: unknown[]): string {
  const rows = data.map((row) => JSON.stringify(row)).join(',\n');
  return `{"fetchedAt":${JSON.stringify(new Date().toISOString())},"data":[\n${rows}\n]}\n`;
}

async function capture(name: string): Promise<void> {
  const load = DATASETS[name];
  if (!load) throw new Error(`Okänd datamängd: ${name}`);
  const data = await load();
  if (data.length === 0) throw new Error('tomt svar, behåller den gamla filen');
  const json = serialize(data);
  writeFileSync(join(OUTPUT_DIR, `${name}.json`), json);
  console.log(`${name}: ${data.length} poster, ${Math.round(json.length / 1024)} kB`);
}

const requested = process.argv.slice(2);
Promise.all(
  (requested.length > 0 ? requested : Object.keys(DATASETS)).map((name) =>
    capture(name).catch((error: unknown) => {
      console.error(`${name}: ${error instanceof Error ? error.message : String(error)}`);
      process.exitCode = 1;
    }),
  ),
);
