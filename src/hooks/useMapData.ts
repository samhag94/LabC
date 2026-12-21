/**
 * Data for the map. The bundled data is returned at once, so that the map shows
 * up without waiting for five services, and is replaced when newer data arrives.
 */
import { useEffect, useState } from 'react';
import {
  getBundledMapDatasets,
  getFirepits,
  getLakes,
  getMonuments,
  getNatureReserves,
  getTrails,
  getWeather,
  type MapDatasets,
} from '../services/dataRepository';
import type { DataResult, WeatherSnapshot } from '../types/geo';

/** How often the current forecast step is looked up again. */
const WEATHER_REFRESH_MS = 15 * 60_000;

async function loadDatasets(): Promise<MapDatasets> {
  const [monuments, reserves, firepits, trails, lakes] = await Promise.all([
    getMonuments(),
    getNatureReserves(),
    getFirepits(),
    getTrails(),
    getLakes(),
  ]);
  return {
    monuments: monuments.data,
    reserves: reserves.data,
    firepits: firepits.data,
    trails: trails.data,
    lakes: lakes.data,
  };
}

export interface MapData {
  datasets: MapDatasets;
  weather: DataResult<WeatherSnapshot> | null;
}

export function useMapData(): MapData {
  const [datasets, setDatasets] = useState(getBundledMapDatasets);
  const [weather, setWeather] = useState<DataResult<WeatherSnapshot> | null>(null);

  useEffect(() => {
    let isCurrent = true;
    loadDatasets().then(
      (loaded) => {
        if (!isCurrent) return;
        // Usually nothing has changed, and rebuilding the map takes a moment.
        setDatasets((current) => (JSON.stringify(current) === JSON.stringify(loaded) ? current : loaded));
      },
      (error: unknown) => console.warn('Kunde inte uppdatera kartans data', error),
    );
    const refreshWeather = () =>
      getWeather().then(
        (result) => isCurrent && setWeather(result),
        (error: unknown) => console.warn('Kunde inte läsa vädret', error),
      );
    void refreshWeather();
    const timer = setInterval(refreshWeather, WEATHER_REFRESH_MS);
    return () => {
      isCurrent = false;
      clearInterval(timer);
    };
  }, []);

  return { datasets, weather };
}
