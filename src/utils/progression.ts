/**
 * Experience points, levels and badges.
 *
 * XP is never stored. It is calculated from what the player has done, so the
 * total always matches its parts and cannot be counted twice.
 */
import type MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import type { WeatherCategory } from '../types/geo';
import { getMonumentStory } from './monumentStory';

export const XP = {
  monument: 100,
  /** Extra for the types in `ICONIC_KINDS`. */
  iconicMonument: 50,
  /** For every full `STEPS_PER_REWARD` steps. */
  steps: 5,
  cell: 10,
  reserve: 150,
  firepit: 50,
} as const;

export const STEPS_PER_REWARD = 100;

/** Rare and famous kinds of monuments. */
const ICONIC_KINDS = ['runsten', 'fornborg'];

/** What has been done so far; everything else in this file follows from it. */
export interface Achievements {
  totalSteps: number;
  monuments: { type: string; weather: WeatherCategory | null }[];
  /** Explored grid cells in Huddinge, and their share of all cells. */
  cells: number;
  explorationShare: number;
  reserves: number;
  firepits: number;
}

const hasKind = (type: string, kind: string): boolean => getMonumentStory(type).kind === kind;

/** XP for discovering a monument of this type. */
export function monumentXp(type: string): number {
  return XP.monument + (ICONIC_KINDS.some((kind) => hasKind(type, kind)) ? XP.iconicMonument : 0);
}

export interface XpBreakdown {
  monuments: number;
  steps: number;
  cells: number;
  reserves: number;
  firepits: number;
  badges: number;
  total: number;
}

export function calculateXp(done: Achievements, badgeIds: readonly string[]): XpBreakdown {
  const parts = {
    monuments: done.monuments.reduce((sum, { type }) => sum + monumentXp(type), 0),
    steps: Math.floor(done.totalSteps / STEPS_PER_REWARD) * XP.steps,
    cells: done.cells * XP.cell,
    reserves: done.reserves * XP.reserve,
    firepits: done.firepits * XP.firepit,
    badges: BADGES.reduce((sum, badge) => sum + (badgeIds.includes(badge.id) ? badge.xp : 0), 0),
  };
  return { ...parts, total: Object.values(parts).reduce((sum, xp) => sum + xp, 0) };
}

export const LEVEL_TITLES = [
  'Nyfiken Vandrare',
  'Stigfinnare',
  'Skogsspanare',
  'Runläsare',
  'Lägereldsväktare',
  'Fornforskare',
  'Naturväktare',
  'Sagoäventyrare',
  'Huddinges Hjälte',
  'Legendarisk Kartritare',
] as const;

/** Total XP where a level starts: 0, 150, 400, 750, 1 200 … */
export function xpForLevel(level: number): number {
  return 50 * (level * level - 1);
}

export interface LevelInfo {
  level: number;
  title: string;
  /** XP collected since this level started, out of `neededXp`. */
  currentXp: number;
  neededXp: number;
}

/** The level for an XP total. Levels never end; the last title is kept. */
export function getLevel(xp: number): LevelInfo {
  const level = Math.floor(Math.sqrt(Math.max(0, xp) / 50 + 1));
  const start = xpForLevel(level);
  return {
    level,
    title: LEVEL_TITLES[Math.min(level, LEVEL_TITLES.length) - 1]!,
    currentXp: xp - start,
    neededXp: xpForLevel(level + 1) - start,
  };
}

export interface Badge {
  id: string;
  name: string;
  /** What to do, written as an instruction. */
  description: string;
  icon: keyof typeof MaterialCommunityIcons.glyphMap;
  xp: number;
  /** The badge is unlocked when `value` reaches this. */
  target: number;
  value: (done: Achievements) => number;
}

const countKind = (kind: string) => (done: Achievements) =>
  done.monuments.filter(({ type }) => hasKind(type, kind)).length;

const WET_WEATHER: (WeatherCategory | null)[] = ['rain', 'heavy_rain', 'thunder', 'snow'];

export const BADGES: readonly Badge[] = [
  {
    id: 'forsta-kilometern', name: 'Första kilometern', description: 'Gå 1 000 steg',
    icon: 'shoe-print', xp: 50, target: 1000, value: (done) => done.totalSteps,
  },
  {
    id: 'stigvandrare', name: 'Stigvandrare', description: 'Gå 5 000 steg',
    icon: 'hiking', xp: 100, target: 5000, value: (done) => done.totalSteps,
  },
  {
    id: 'langvandrare', name: 'Långvandrare', description: 'Gå 15 000 steg',
    icon: 'image-filter-hdr', xp: 200, target: 15000, value: (done) => done.totalSteps,
  },
  {
    id: 'forsta-fyndet', name: 'Första fyndet', description: 'Upptäck en fornlämning',
    icon: 'magnify', xp: 50, target: 1, value: (done) => done.monuments.length,
  },
  {
    id: 'historiejagare', name: 'Historiejägare', description: 'Upptäck 5 fornlämningar',
    icon: 'compass-rose', xp: 100, target: 5, value: (done) => done.monuments.length,
  },
  {
    id: 'fornminnesmastare', name: 'Fornminnesmästare', description: 'Upptäck 15 fornlämningar',
    icon: 'trophy', xp: 200, target: 15, value: (done) => done.monuments.length,
  },
  {
    id: 'runlasare', name: 'Runläsare', description: 'Upptäck en runsten eller runristning',
    icon: 'script-text', xp: 100, target: 1, value: countKind('runsten'),
  },
  {
    id: 'borgerovrare', name: 'Borgerövrare', description: 'Upptäck en fornborg',
    icon: 'castle', xp: 100, target: 1, value: countKind('fornborg'),
  },
  {
    id: 'skogsvan', name: 'Skogsvän', description: 'Besök ett naturreservat',
    icon: 'pine-tree', xp: 50, target: 1, value: (done) => done.reserves,
  },
  {
    id: 'reservatsamlare', name: 'Reservatsamlare', description: 'Besök 3 naturreservat',
    icon: 'forest', xp: 150, target: 3, value: (done) => done.reserves,
  },
  {
    id: 'lagereldsfantast', name: 'Lägereldsfantast', description: 'Besök 3 eldplatser',
    icon: 'campfire', xp: 100, target: 3, value: (done) => done.firepits,
  },
  {
    id: 'kartritare', name: 'Kartritare', description: 'Utforska 1 % av Huddinge',
    icon: 'map-check', xp: 150, target: 0.01, value: (done) => done.explorationShare,
  },
  {
    id: 'vaderbiten', name: 'Väderbiten', description: 'Upptäck en fornlämning i regn eller snö',
    icon: 'weather-pouring', xp: 100, target: 1,
    value: (done) => done.monuments.filter(({ weather }) => WET_WEATHER.includes(weather)).length,
  },
];

/** How far the player has come with a badge, from 0 to 1. */
export function badgeProgress(badge: Badge, done: Achievements): number {
  return Math.min(1, badge.value(done) / badge.target);
}

/** Badges whose condition is met but that have not been handed out yet. */
export function newBadges(done: Achievements, badgeIds: readonly string[]): Badge[] {
  return BADGES.filter((badge) => !badgeIds.includes(badge.id) && badge.value(done) >= badge.target);
}
