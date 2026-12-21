import type { BBox, LatLng } from '../types/geo';

/** Approximate centre of Huddinge municipality (WGS84). */
export const HUDDINGE_CENTER: LatLng = { lat: 59.2367, lng: 17.9819 };

/** Approximate bounding box of the municipality (WGS84). */
export const HUDDINGE_BBOX: BBox = { west: 17.78, south: 59.14, east: 18.2, north: 59.3 };

/** Official municipality code, used by Naturvårdsregistret. */
export const HUDDINGE_MUNICIPALITY_CODE = '0126';

/** Municipality name as indexed by K-samsök. */
export const HUDDINGE_MUNICIPALITY_NAME = 'Huddinge';

/** A named place that demo mode can jump to. */
export interface HuddingeSpot {
  id: string;
  name: string;
  description: string;
  location: LatLng;
}

/**
 * Trails in Naturvårdsverket's Friluftsliv dataset with geometry inside
 * `HUDDINGE_BBOX`. The API cannot search by position, so the list is produced
 * by `npm run discover-friluftsliv` (3 617 trails checked on 2026-12-21).
 */
export const HUDDINGE_TRAIL_IDS = [584460, 584461, 584534, 584559, 584562, 584626] as const;

/**
 * Quick-jump places for demo mode. Reserve positions are label points computed
 * from Naturvårdsregistret; monument positions come from RAÄ's register and
 * Fullersta gård from OpenStreetMap.
 */
export const HUDDINGE_SPOTS: HuddingeSpot[] = [
  {
    id: 'huddinge-centrum',
    name: 'Huddinge centrum',
    description: 'Mitt i kommunen, en bra startpunkt.',
    location: HUDDINGE_CENTER,
  },
  {
    id: 'fullersta',
    name: 'Fullersta',
    description: 'Fullersta gård, strax väster om centrum.',
    location: { lat: 59.23888, lng: 17.97481 },
  },
  {
    id: 'gommaren',
    name: 'Gömmaren',
    description: 'Stort skogsreservat runt sjön Gömmaren.',
    location: { lat: 59.25612, lng: 17.92228 },
  },
  {
    id: 'orlangen',
    name: 'Orlången',
    description: 'Huddinges största naturreservat, runt sjön Orlången.',
    location: { lat: 59.21193, lng: 18.03792 },
  },
  {
    id: 'flemingsbergsskogen',
    name: 'Flemingsbergsskogen',
    description: 'Skog och hällmarker nära Flemingsberg.',
    location: { lat: 59.20425, lng: 17.96809 },
  },
  {
    id: 'paradiset',
    name: 'Paradiset',
    description: 'Vildmark på gränsen till Haninge.',
    location: { lat: 59.15782, lng: 18.04396 },
  },
  {
    id: 'glado-kvarnsjon',
    name: 'Gladö Kvarnsjön',
    description: 'Naturreservat vid Gladö kvarn.',
    location: { lat: 59.18248, lng: 17.97988 },
  },
  {
    id: 'sverkers-runor',
    name: 'Sverkers runor',
    description: '”Sverker lät göra bron efter Ärengunn, sin goda moder.” (Huddinge 24:1)',
    location: { lat: 59.234717, lng: 17.914611 },
  },
  {
    id: 'fornborgen-adran',
    name: 'Fornborgen vid Ådran',
    description: 'Forntida borg vid sjön Ådran. (Huddinge 73:1)',
    location: { lat: 59.162957, lng: 18.026544 },
  },
  {
    id: 'vardkasen',
    name: 'Vårdkasen',
    description: 'Här tändes eldar för att varna för fiender. (Huddinge 221:1)',
    location: { lat: 59.228949, lng: 17.954911 },
  },
  {
    id: 'onskestenen',
    name: 'Önskestenen',
    description: 'Gammalt offerkast där man lämnade en sten för lycka. (Huddinge 244:1)',
    location: { lat: 59.209785, lng: 17.995735 },
  },
];
