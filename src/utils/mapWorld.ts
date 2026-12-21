/** Turns the app's datasets into the compact world that the map engine draws. */
import type { PolygonRings } from '../types/geo';
import type { MapDatasets } from '../services/dataRepository';
import type { LandmarkKind, MapWorld, RevealedCircle } from '../types/mapBridge';
import { getMonumentStory } from './monumentStory';

/** 3D landmark for each kind of story; everything else becomes a cairn. */
const LANDMARKS: Record<string, LandmarkKind> = {
  runsten: 'runestone',
  hallristning: 'runestone',
  gravfalt: 'stone_circle',
  stensattning: 'stone_circle',
  begravningsplats: 'stone_circle',
  gravhog: 'mound',
  skarvstenshog: 'mound',
  fornborg: 'fort',
  varn: 'fort',
  husgrund: 'house',
  arbetsplats: 'house',
  odling: 'house',
  boplats: 'camp',
  fyndplats: 'camp',
};

/** The 3D landmark that a monument of this type turns into. */
export function landmarkFor(type: string): LandmarkKind {
  return LANDMARKS[getMonumentStory(type).kind] ?? 'cairn';
}

export function buildMapWorld(data: MapDatasets, boundary: PolygonRings[]): MapWorld {
  return {
    boundary,
    reserves: data.reserves.map(({ id, name, polygons, center, areaHa }) => ({ id, name, polygons, center, areaHa })),
    lakes: data.lakes.map(({ id, name, polygons, center, areaHa }) => ({ id, name, polygons, center, areaHa })),
    trails: data.trails.map(({ id, name, lines }) => ({ id, name, lines })),
    firepits: data.firepits.map(({ id, name, location }) => ({ id, name, location })),
    monuments: data.monuments.map(({ id, name, location, type }) => ({
      id,
      name,
      location,
      landmark: landmarkFor(type),
    })),
  };
}

/**
 * Land that is already explored when the app starts for the first time: the
 * forest around Gömmaren and a walk from there to Huddinge centrum. It shows
 * at once what the map turns into, and what is left to discover.
 */
export const STARTER_REVEALED: RevealedCircle[] = [
  { lat: 59.2545, lng: 17.9205, radiusMeters: 1050 },
  { lat: 59.2478, lng: 17.9285, radiusMeters: 650 },
  { lat: 59.2441, lng: 17.9405, radiusMeters: 380 },
  { lat: 59.2418, lng: 17.9515, radiusMeters: 320 },
  { lat: 59.2397, lng: 17.9625, radiusMeters: 320 },
  { lat: 59.2383, lng: 17.9725, radiusMeters: 340 },
  { lat: 59.2367, lng: 17.9819, radiusMeters: 560 },
];
