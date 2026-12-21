/**
 * The message protocol between React Native and the map engine in the WebView.
 *
 * Both sides import this file, so a change that only one of them handles fails
 * the type check. Messages are JSON strings. Coordinates are always WGS84.
 */
import type { LatLng, PolygonRings, Position, WeatherSnapshot } from './geo';
import type { WeatherEffects } from '../utils/weatherEffects';

/** An area with a name: a nature reserve or a lake. */
export interface MapArea {
  id: string;
  name: string;
  polygons: PolygonRings[];
  center: LatLng;
  areaHa: number;
}

export interface MapTrail {
  id: string;
  name: string;
  lines: Position[][];
}

export interface MapFirepit {
  id: string;
  name: string;
  location: LatLng;
}

export interface MapMonument {
  id: string;
  name: string;
  location: LatLng;
  /** Which 3D landmark to show once the monument has been discovered. */
  landmark: LandmarkKind;
}

/** The 3D models that a discovered monument can become. */
export type LandmarkKind = 'runestone' | 'stone_circle' | 'mound' | 'fort' | 'house' | 'camp' | 'cairn';

/** Everything static on the map. Sent once, and again only if the data changes. */
export interface MapWorld {
  /** Outline of the municipality. */
  boundary: PolygonRings[];
  reserves: MapArea[];
  lakes: MapArea[];
  trails: MapTrail[];
  firepits: MapFirepit[];
  monuments: MapMonument[];
}

/** A circle of revealed land in the fog of war. */
export interface RevealedCircle extends LatLng {
  radiusMeters: number;
}

export interface PlayerState extends LatLng {
  /** Compass heading in degrees, 0 = north, clockwise. Null when unknown. */
  heading: number | null;
}

/** `2d` looks straight down, `3d` tilts the camera towards the horizon. */
export type TiltMode = '2d' | '3d';

export type PoiKind = 'monument' | 'firepit' | 'reserve' | 'trail';

export type RNToMapMessage =
  | { type: 'INIT_WORLD'; world: MapWorld }
  | { type: 'UPDATE_PLAYER'; player: PlayerState | null }
  | { type: 'UPDATE_DISCOVERED'; circles: RevealedCircle[]; discoveredMonumentIds: string[] }
  | { type: 'UPDATE_WEATHER'; weather: WeatherSnapshot; effects: WeatherEffects }
  | {
      type: 'FOCUS_LOCATION';
      lat: number;
      lng: number;
      /** Keeps the current zoom when omitted. */
      zoom?: number;
      /** Keeps the current bearing when omitted. */
      bearing?: number;
      /** Jumps instead of flying there. */
      instant?: boolean;
      /** Glides along with a walking player. Meant to be sent many times a second. */
      follow?: boolean;
    }
  | { type: 'SET_TILT_MODE'; mode: TiltMode }
  | { type: 'ZOOM_BY'; delta: number }
  | { type: 'RESET_NORTH' }
  /** Stops rendering while the app is in the background. */
  | { type: 'SET_PAUSED'; paused: boolean };

export interface CameraState {
  zoom: number;
  centerLat: number;
  centerLng: number;
  /** Compass direction that is up on the screen, 0-360. */
  bearing: number;
  tiltMode: TiltMode;
  /** Number of monuments currently drawn. */
  visiblePoiCount: number;
  /** False when the user has to zoom in to see monuments. */
  showDetailedPois: boolean;
}

export type MapToRNMessage =
  /** The engine can receive messages. */
  | { type: 'MAP_READY' }
  /** `INIT_WORLD` has been built and the first frame is on screen. */
  | { type: 'WORLD_READY'; buildMs: number }
  /** `at` is the ground under the finger. `distanceMeters` is measured from the player; null without a position. */
  | { type: 'POI_TAPPED'; id: string; kind: PoiKind; at: LatLng; distanceMeters: number | null }
  | { type: 'MAP_TAPPED'; lat: number; lng: number }
  | ({ type: 'CAMERA_CHANGED' } & CameraState)
  /** Something failed inside the WebView, for example WebGL being unavailable. */
  | { type: 'MAP_ERROR'; message: string };

const MAP_MESSAGE_TYPES: readonly MapToRNMessage['type'][] = [
  'MAP_READY',
  'WORLD_READY',
  'POI_TAPPED',
  'MAP_TAPPED',
  'CAMERA_CHANGED',
  'MAP_ERROR',
];

const RN_MESSAGE_TYPES: readonly RNToMapMessage['type'][] = [
  'INIT_WORLD',
  'UPDATE_PLAYER',
  'UPDATE_DISCOVERED',
  'UPDATE_WEATHER',
  'FOCUS_LOCATION',
  'SET_TILT_MODE',
  'ZOOM_BY',
  'RESET_NORTH',
  'SET_PAUSED',
];

function parse<T extends { type: string }>(raw: unknown, types: readonly string[]): T | null {
  if (typeof raw !== 'string') return null;
  try {
    const message = JSON.parse(raw) as T | null;
    return message && types.includes(message.type) ? message : null;
  } catch {
    return null;
  }
}

/** Parses a message from the WebView. Anything unknown gives null. */
export const parseMapMessage = (raw: unknown): MapToRNMessage | null =>
  parse<MapToRNMessage>(raw, MAP_MESSAGE_TYPES);

/** Parses a message from React Native. Anything unknown gives null. */
export const parseRNMessage = (raw: unknown): RNToMapMessage | null =>
  parse<RNToMapMessage>(raw, RN_MESSAGE_TYPES);
