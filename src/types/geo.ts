/**
 * Shared domain types. Every coordinate that leaves the API layer is WGS84
 * (EPSG:4326). Geometry uses GeoJSON order `[lng, lat]`; single points use the
 * explicit `{ lat, lng }` shape so that the two can never be mixed up silently.
 */

/** A WGS84 point. */
export interface LatLng {
  lat: number;
  lng: number;
}

/** A WGS84 position in GeoJSON order: `[lng, lat]`. */
export type Position = [lng: number, lat: number];

/** A closed ring of positions. */
export type Ring = Position[];

/** A polygon: the outer ring followed by any holes. */
export type PolygonRings = Ring[];

/** WGS84 bounding box in degrees. */
export interface BBox {
  west: number;
  south: number;
  east: number;
  north: number;
}

/** Weather categories that the 3D scene can render. */
export type WeatherCategory =
  | 'clear'
  | 'partly_cloudy'
  | 'cloudy'
  | 'fog'
  | 'rain'
  | 'heavy_rain'
  | 'snow'
  | 'thunder';

/** One forecast step from SMHI, normalized for the UI. */
export interface WeatherSnapshot {
  /** Air temperature in °C. */
  temperature: number;
  /** Mean wind speed in m/s. */
  windSpeed: number;
  /** Mean precipitation for the forecast interval in mm. */
  precipitationMm: number;
  /** Cloud cover from 0 (clear) to 1 (overcast). SMHI reports octas (0-8). */
  cloudCover: number;
  /** SMHI weather symbol, 1-27. */
  symbolCode: number;
  category: WeatherCategory;
  /** Swedish description of the symbol, e.g. "Lätta regnskurar". */
  description: string;
  /** ISO 8601 time that the forecast is valid for. */
  forecastTime: string;
}

/** A nature reserve from Naturvårdsregistret. */
export interface NatureReserve {
  /** NVR id, e.g. "2001392". */
  id: string;
  name: string;
  /** One entry per polygon; several for multipolygons. */
  polygons: PolygonRings[];
  /** Area in hectares, computed from the geometry. */
  areaHa: number;
  /** Label point inside the largest polygon. */
  center: LatLng;
  municipalities: string[];
  manager: string | null;
  /** ISO date of the original protection decision. */
  protectedSince: string | null;
  /** Swedish text based on the registered purposes ("syften"). */
  description: string;
  /** Public page about the reserve. */
  url: string;
}

/** A lake from OpenStreetMap. */
export interface Lake {
  /** Source-prefixed id, e.g. "osm:way/123". */
  id: string;
  name: string;
  /** One entry per polygon; holes are islands. */
  polygons: PolygonRings[];
  areaHa: number;
  /** Label point on the largest water surface. */
  center: LatLng;
}

/** A trail ("led"/"stig") from Naturvårdsverket Friluftsliv or OpenStreetMap. */
export interface Trail {
  /** Friluftsliv `did`, or a source-prefixed id such as "osm:relation/7012963". */
  id: string;
  name: string;
  /** Trail marking, e.g. "Orange". */
  marking: string | null;
  description: string | null;
  /** One polyline per trail section inside the Huddinge area. */
  lines: Position[][];
  lengthMeters: number;
  source: 'naturvardsverket' | 'openstreetmap';
}

/** An ancient monument / cultural remain from RAÄ. */
export interface Monument {
  /** UUID of the remain in RAÄ's Kulturmiljöregister. */
  id: string;
  /** Lämningsnummer, e.g. "L2016:837". */
  lamningNumber: string | null;
  /** RAÄ number, e.g. "Huddinge 73:1". */
  raaNumber: string | null;
  /** Own name if it has one ("Vårdkasen"), otherwise the type. */
  name: string;
  /** Lämningstyp, e.g. "Gravfält". */
  type: string;
  /** Antikvarisk bedömning, e.g. "Fornlämning". */
  assessment: string | null;
  location: LatLng;
  /** Shortened description for lists and markers. */
  shortDescription: string;
  /** K-samsök URI: stable linked-data identifier. */
  uri: string;
  /** Human-readable page in Fornsök. */
  fornsokUrl: string;
}

/** An image attached to a monument, with the attribution its licence requires. */
export interface MonumentImage {
  thumbnailUrl: string;
  imageUrl: string | null;
  caption: string | null;
  byline: string | null;
  licenseUrl: string | null;
}

/** Extra history for one monument, loaded on demand from K-samsök. */
export interface MonumentHistory {
  uri: string;
  /** Full, unedited descriptions from RAÄ. */
  descriptions: string[];
  /** Historical period if the record or its text states one. */
  timePeriod: string | null;
  images: MonumentImage[];
  sourceUrl: string;
}

/** A place where you can light a fire. */
export interface Firepit {
  /** Source-prefixed id, e.g. "osm:node/1757719018". */
  id: string;
  name: string;
  location: LatLng;
  description: string | null;
  /** True when there is a wind shelter or roof at the site. */
  hasShelter: boolean;
  source: 'naturvardsverket' | 'openstreetmap';
}

/** Where a dataset came from the last time it was loaded. */
export type DataSource = 'live' | 'cache' | 'fallback';

/** A dataset together with its provenance. */
export interface DataResult<T> {
  data: T;
  source: DataSource;
  /** ISO time when the data was fetched from the API. */
  fetchedAt: string;
  /** Set when a live refresh failed and older data was returned instead. */
  error?: string;
}
