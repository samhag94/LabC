/**
 * Translates a weather forecast into settings for the 3D scene. The engine only
 * knows about these numbers and never about SMHI's categories.
 */
import type { WeatherCategory, WeatherSnapshot } from '../types/geo';

type Rgb = readonly [r: number, g: number, b: number];

/** Every strength is between 0 (off) and 1 (full). */
export interface WeatherEffects {
  /** Falling rain streaks and ripples on the ground. */
  rain: number;
  /** Swirling snowflakes. */
  snow: number;
  /** Frost that whitens the revealed land. */
  frost: number;
  /** How much of the sky the drifting 3D clouds fill. */
  clouds: number;
  /** 0 = white fair-weather clouds, 1 = black storm clouds. */
  cloudDarkness: number;
  /** Layers of mist over the ground. */
  fog: number;
  /** Floating, sunlit motes. */
  motes: number;
  /** Periodic lightning flashes. */
  lightning: boolean;
  /** Drift in m/s, taken from the forecast. */
  wind: number;
  /** Direct sunlight, 0-1.5. */
  sun: number;
  sunColor: Rgb;
  /** Light from the sky, 0-1. */
  ambient: number;
  ambientColor: Rgb;
}

type BaseEffects = Omit<WeatherEffects, 'wind' | 'lightning' | 'frost'>;

const GOLDEN: Rgb = [1, 0.9, 0.68];
const WHITE: Rgb = [1, 0.98, 0.94];
const COOL: Rgb = [0.78, 0.86, 1];

const BASE: Record<WeatherCategory, BaseEffects> = {
  clear: {
    rain: 0, snow: 0, clouds: 0, cloudDarkness: 0, fog: 0, motes: 1,
    sun: 1.15, sunColor: GOLDEN, ambient: 0.62, ambientColor: [0.86, 0.93, 1],
  },
  partly_cloudy: {
    rain: 0, snow: 0, clouds: 0.45, cloudDarkness: 0.05, fog: 0, motes: 0.4,
    sun: 1, sunColor: WHITE, ambient: 0.62, ambientColor: [0.88, 0.94, 1],
  },
  cloudy: {
    rain: 0, snow: 0, clouds: 0.95, cloudDarkness: 0.3, fog: 0.08, motes: 0,
    sun: 0.62, sunColor: [0.95, 0.96, 1], ambient: 0.68, ambientColor: [0.88, 0.92, 0.98],
  },
  fog: {
    rain: 0, snow: 0, clouds: 0.25, cloudDarkness: 0.2, fog: 1, motes: 0,
    sun: 0.4, sunColor: [1, 0.97, 0.9], ambient: 0.78, ambientColor: [0.92, 0.94, 0.96],
  },
  rain: {
    rain: 0.5, snow: 0, clouds: 0.75, cloudDarkness: 0.6, fog: 0.15, motes: 0,
    sun: 0.42, sunColor: COOL, ambient: 0.62, ambientColor: [0.74, 0.84, 0.98],
  },
  heavy_rain: {
    rain: 1, snow: 0, clouds: 1, cloudDarkness: 0.78, fog: 0.25, motes: 0,
    sun: 0.32, sunColor: COOL, ambient: 0.62, ambientColor: [0.68, 0.79, 0.95],
  },
  snow: {
    rain: 0, snow: 0.75, clouds: 0.5, cloudDarkness: 0.15, fog: 0.18, motes: 0,
    sun: 0.7, sunColor: [0.93, 0.96, 1], ambient: 0.74, ambientColor: [0.84, 0.92, 1],
  },
  thunder: {
    rain: 0.9, snow: 0, clouds: 1, cloudDarkness: 1, fog: 0.2, motes: 0,
    sun: 0.24, sunColor: COOL, ambient: 0.54, ambientColor: [0.64, 0.7, 0.95],
  },
};

const clamp01 = (value: number): number => Math.min(1, Math.max(0, value));

/** Maps a forecast to scene settings. */
export function getWeatherEffects(weather: WeatherSnapshot): WeatherEffects {
  const effects = { ...BASE[weather.category] };
  // Measured precipitation makes a drizzle and a downpour look different.
  const extra = clamp01(weather.precipitationMm / 4) * 0.25;
  if (effects.rain > 0) effects.rain = clamp01(effects.rain + extra);
  if (effects.snow > 0) effects.snow = clamp01(effects.snow + extra);
  if (weather.category === 'partly_cloudy') {
    effects.clouds = clamp01(Math.max(0.3, weather.cloudCover * 0.8));
  }
  return {
    ...effects,
    frost: weather.category === 'snow' ? 1 : weather.temperature <= -2 ? 0.45 : 0,
    lightning: weather.category === 'thunder',
    wind: Math.min(25, Math.max(0.5, weather.windSpeed)),
  };
}

/** Example values for the weather preview: category, °C, m/s, mm, cover, symbol, text. */
const PREVIEWS: Record<
  WeatherCategory,
  Pick<
    WeatherSnapshot,
    'temperature' | 'windSpeed' | 'precipitationMm' | 'cloudCover' | 'symbolCode' | 'description'
  >
> = {
  clear: { temperature: 19, windSpeed: 2, precipitationMm: 0, cloudCover: 0, symbolCode: 1, description: 'Klart' },
  partly_cloudy: { temperature: 15, windSpeed: 4, precipitationMm: 0, cloudCover: 0.5, symbolCode: 3, description: 'Växlande molnighet' },
  cloudy: { temperature: 11, windSpeed: 5, precipitationMm: 0, cloudCover: 1, symbolCode: 6, description: 'Mulet' },
  fog: { temperature: 6, windSpeed: 1, precipitationMm: 0, cloudCover: 1, symbolCode: 7, description: 'Dimma' },
  rain: { temperature: 9, windSpeed: 5, precipitationMm: 1, cloudCover: 0.9, symbolCode: 18, description: 'Lätt regn' },
  heavy_rain: { temperature: 10, windSpeed: 9, precipitationMm: 6, cloudCover: 1, symbolCode: 20, description: 'Kraftigt regn' },
  snow: { temperature: -4, windSpeed: 3, precipitationMm: 1, cloudCover: 0.9, symbolCode: 26, description: 'Måttligt snöfall' },
  thunder: { temperature: 17, windSpeed: 11, precipitationMm: 5, cloudCover: 1, symbolCode: 21, description: 'Åska' },
};

/** The order in which the preview button steps through the weather types. */
export const WEATHER_PREVIEW_ORDER: readonly WeatherCategory[] = [
  'clear',
  'partly_cloudy',
  'cloudy',
  'fog',
  'rain',
  'heavy_rain',
  'thunder',
  'snow',
];

/** A made-up forecast for trying out a weather type without waiting for it. */
export function createPreviewWeather(category: WeatherCategory): WeatherSnapshot {
  return { ...PREVIEWS[category], category, forecastTime: new Date().toISOString() };
}
