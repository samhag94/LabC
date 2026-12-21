import type { WeatherCategory } from '../types/geo';
import { createPreviewWeather, getWeatherEffects, WEATHER_PREVIEW_ORDER } from '../utils/weatherEffects';

const effectsFor = (category: WeatherCategory, extra = {}) =>
  getWeatherEffects({ ...createPreviewWeather(category), ...extra });

describe('getWeatherEffects', () => {
  it('only lets it rain or snow in the right weather', () => {
    for (const category of WEATHER_PREVIEW_ORDER) {
      const effects = effectsFor(category);
      expect(effects.rain > 0).toBe(['rain', 'heavy_rain', 'thunder'].includes(category));
      expect(effects.snow > 0).toBe(category === 'snow');
      expect(effects.lightning).toBe(category === 'thunder');
    }
  });

  it('gives clear weather golden sun and motes but no clouds', () => {
    const effects = effectsFor('clear');
    expect(effects).toMatchObject({ clouds: 0, motes: 1, fog: 0 });
    const [red, , blue] = effects.sunColor;
    expect(red).toBeGreaterThan(blue);
  });

  it('grades clouds, darkness and rain', () => {
    expect(effectsFor('cloudy').clouds).toBeGreaterThan(effectsFor('partly_cloudy').clouds);
    expect(effectsFor('heavy_rain').rain).toBeGreaterThan(effectsFor('rain').rain);
    expect(effectsFor('thunder').cloudDarkness).toBeGreaterThan(effectsFor('rain').cloudDarkness);
    expect(effectsFor('thunder').sun).toBeLessThan(effectsFor('clear').sun);
    expect(effectsFor('fog').fog).toBe(1);
  });

  it('follows the measured precipitation, cloud cover, wind and temperature', () => {
    expect(effectsFor('rain', { precipitationMm: 4 }).rain).toBeGreaterThan(
      effectsFor('rain', { precipitationMm: 0.1 }).rain,
    );
    expect(effectsFor('partly_cloudy', { cloudCover: 0.8 }).clouds).toBeGreaterThan(
      effectsFor('partly_cloudy', { cloudCover: 0.4 }).clouds,
    );
    expect(effectsFor('clear', { windSpeed: 12 }).wind).toBe(12);
    expect(effectsFor('clear', { temperature: -8 }).frost).toBeGreaterThan(0);
    expect(effectsFor('clear', { temperature: 5 }).frost).toBe(0);
  });

  it('keeps every strength between 0 and 1', () => {
    for (const category of WEATHER_PREVIEW_ORDER) {
      const { rain, snow, frost, clouds, cloudDarkness, fog, motes } = effectsFor(category, { precipitationMm: 80 });
      for (const value of [rain, snow, frost, clouds, cloudDarkness, fog, motes]) {
        expect(value).toBeGreaterThanOrEqual(0);
        expect(value).toBeLessThanOrEqual(1);
      }
    }
  });

  it('previews every weather type once', () => {
    expect(new Set(WEATHER_PREVIEW_ORDER).size).toBe(8);
    expect(createPreviewWeather('snow')).toMatchObject({ category: 'snow', temperature: -4 });
  });
});
