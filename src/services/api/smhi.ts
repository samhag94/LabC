/**
 * SMHI point forecast, model SNOW1gv1.
 *
 * Verified endpoint (the documentation page is opendata.smhi.se/metfcst/snow1gv1):
 * `opendata-download-metfcst.smhi.se/api/category/snow1g/version/1/geotype/point/lon/{lon}/lat/{lat}/data.json`
 *
 * Differences from the older PMP3g API: parameters are plain keys in `data`
 * (`air_temperature`) and no longer a `parameters` array, and the time key is
 * `time`. Coordinates are WGS84 with at most 6 decimals.
 */
import type { LatLng, WeatherCategory, WeatherSnapshot } from '../../types/geo';
import { fetchJson } from './http';

const BASE_URL = 'https://opendata-download-metfcst.smhi.se/api/category/snow1g/version/1';
/** SMHI's marker for a missing value. */
const MISSING_VALUE = 9999;

/** The parts of the SNOW1gv1 response that we use. */
export interface SmhiResponse {
  referenceTime: string;
  timeSeries: { time: string; data: Record<string, number | undefined> }[];
}

/** SMHI weather symbols 1-27 with Swedish text and 3D weather category. */
const SYMBOLS: Record<number, [description: string, category: WeatherCategory]> = {
  1: ['Klart', 'clear'],
  2: ['Nästan klart', 'clear'],
  3: ['Växlande molnighet', 'partly_cloudy'],
  4: ['Halvklart', 'partly_cloudy'],
  5: ['Molnigt', 'cloudy'],
  6: ['Mulet', 'cloudy'],
  7: ['Dimma', 'fog'],
  8: ['Lätta regnskurar', 'rain'],
  9: ['Måttliga regnskurar', 'rain'],
  10: ['Kraftiga regnskurar', 'heavy_rain'],
  11: ['Åskskurar', 'thunder'],
  12: ['Lätta byar av regn och snö', 'snow'],
  13: ['Måttliga byar av regn och snö', 'snow'],
  14: ['Kraftiga byar av regn och snö', 'snow'],
  15: ['Lätta snöbyar', 'snow'],
  16: ['Måttliga snöbyar', 'snow'],
  17: ['Kraftiga snöbyar', 'snow'],
  18: ['Lätt regn', 'rain'],
  19: ['Måttligt regn', 'rain'],
  20: ['Kraftigt regn', 'heavy_rain'],
  21: ['Åska', 'thunder'],
  22: ['Lätt snöblandat regn', 'snow'],
  23: ['Måttligt snöblandat regn', 'snow'],
  24: ['Kraftigt snöblandat regn', 'snow'],
  25: ['Lätt snöfall', 'snow'],
  26: ['Måttligt snöfall', 'snow'],
  27: ['Ymnigt snöfall', 'snow'],
};

/** Swedish text and 3D category for an SMHI symbol code. */
export function describeSymbol(code: number): { description: string; category: WeatherCategory } {
  const [description, category] = SYMBOLS[code] ?? ['Okänt väder', 'cloudy'];
  return { description, category };
}

/** Converts the raw forecast to snapshots. Steps without core values are skipped. */
export function parseForecast(response: SmhiResponse): WeatherSnapshot[] {
  return response.timeSeries.flatMap(({ time, data }) => {
    const read = (key: string): number | null => {
      const value = data[key];
      return typeof value === 'number' && value !== MISSING_VALUE ? value : null;
    };
    const temperature = read('air_temperature');
    const symbolCode = read('symbol_code');
    if (temperature === null || symbolCode === null) return [];
    return [
      {
        temperature,
        windSpeed: read('wind_speed') ?? 0,
        precipitationMm: read('precipitation_amount_mean') ?? 0,
        cloudCover: Math.min(1, (read('cloud_area_fraction') ?? 0) / 8),
        symbolCode,
        ...describeSymbol(symbolCode),
        forecastTime: time,
      },
    ];
  });
}

/** Picks the forecast step closest to `now`. */
export function selectSnapshot(
  forecast: WeatherSnapshot[],
  now: Date = new Date(),
): WeatherSnapshot | null {
  const distance = (s: WeatherSnapshot): number => Math.abs(Date.parse(s.forecastTime) - now.getTime());
  return forecast.reduce<WeatherSnapshot | null>(
    (best, step) => (best && distance(best) <= distance(step) ? best : step),
    null,
  );
}

/** Fetches the whole forecast (about ten days) for a point. */
export async function fetchForecast({ lat, lng }: LatLng): Promise<WeatherSnapshot[]> {
  const url = `${BASE_URL}/geotype/point/lon/${lng.toFixed(6)}/lat/${lat.toFixed(6)}/data.json`;
  return parseForecast(await fetchJson<SmhiResponse>(url));
}
