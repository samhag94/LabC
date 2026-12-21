/**
 * The saved game and the rules that change it, as pure functions. Each action
 * takes the current progress and returns the next one; nothing is mutated.
 */
import type { LatLng, Monument, NatureReserve, Firepit, PolygonRings, Position, WeatherCategory } from '../types/geo';
import type { RevealedCircle } from '../types/mapBridge';
import { isPointInPolygons, roundPosition } from '../utils/coordinates';
import { countExplored, explorationShare, isNewPlace } from '../utils/exploration';
import { localDay } from '../utils/format';
import { isWithinDiscoveryRange } from '../utils/mapVisibility';
import { BADGES, calculateXp, getLevel, newBadges, type Achievements, type LevelInfo, type XpBreakdown } from '../utils/progression';

/** Something that has been visited, with the name it had at the time. */
export interface Visit {
  name: string;
  /** ISO time. */
  at: string;
}

export interface MonumentVisit extends Visit {
  type: string;
  /** The real weather at the time; null when it was unknown. */
  weather: WeatherCategory | null;
}

export interface GameProgress {
  version: 1;
  steps: { total: number; today: number; /** Local day that `today` counts. */ day: string };
  /** Land that is shown in 3D from the start. It gives no XP and no percentage. */
  starters: RevealedCircle[];
  /** Places where the player has been, `[lng, lat]`, at least 25 m apart. */
  places: Position[];
  /** Visits by id. */
  monuments: Record<string, MonumentVisit>;
  reserves: Record<string, Visit>;
  firepits: Record<string, Visit>;
  /** Badge id to the ISO time when it was unlocked. */
  badges: Record<string, string>;
  /** Badges that have not been looked at in the journal. */
  unseenBadges: string[];
}

/** The parts of the map data that the rules need. */
export interface GameWorld {
  boundary: PolygonRings[];
  reserves: Pick<NatureReserve, 'id' | 'name' | 'polygons'>[];
  firepits: Pick<Firepit, 'id' | 'name' | 'location'>[];
}

/** On Gömmarrundan, 42 m from an ancient settlement and close to a firepit. */
export const START_POSITION: LatLng = { lat: 59.25369, lng: 17.92462 };

/** Radius of the land that is already explored around a starting point. */
export const STARTER_RADIUS_M = 380;

const starterAround = ({ lat, lng }: LatLng): RevealedCircle => ({ lat, lng, radiusMeters: STARTER_RADIUS_M });

export const NEW_GAME: GameProgress = {
  version: 1,
  steps: { total: 0, today: 0, day: '' },
  starters: [starterAround(START_POSITION)],
  places: [],
  monuments: {},
  reserves: {},
  firepits: {},
  badges: {},
  unseenBadges: [],
};

/** Reads a saved game. Null means that there is none, or that it is broken. */
export function parseProgress(raw: string | null): GameProgress | null {
  if (!raw) return null;
  try {
    const saved = JSON.parse(raw) as Partial<GameProgress> | null;
    if (saved?.version !== 1 || !Array.isArray(saved.places) || typeof saved.steps?.total !== 'number') return null;
    return { ...NEW_GAME, ...saved };
  } catch {
    return null;
  }
}

/** Everything that the game shows about the player, calculated from the save. */
export interface GameStats {
  achievements: Achievements;
  xp: XpBreakdown;
  level: LevelInfo;
}

export function getStats(progress: GameProgress, boundary: PolygonRings[]): GameStats {
  const achievements: Achievements = {
    totalSteps: progress.steps.total,
    monuments: Object.values(progress.monuments),
    cells: countExplored(boundary, progress.places),
    explorationShare: explorationShare(boundary, progress.places),
    reserves: Object.keys(progress.reserves).length,
    firepits: Object.keys(progress.firepits).length,
  };
  const xp = calculateXp(achievements, Object.keys(progress.badges));
  return { achievements, xp, level: getLevel(xp.total) };
}

/** Steps today; yesterday's count is not shown as today's. */
export function stepsToday({ steps }: GameProgress, now = new Date()): number {
  return steps.day === localDay(now) ? steps.today : 0;
}

export function addSteps(progress: GameProgress, count: number, now: Date): GameProgress {
  const added = Math.floor(count);
  if (!Number.isFinite(added) || added <= 0) return progress;
  return {
    ...progress,
    steps: { total: progress.steps.total + added, today: stepsToday(progress, now) + added, day: localDay(now) },
  };
}

/** Records that the player is at a place: fog of war, reserves and firepits. */
export function visitPlace(progress: GameProgress, point: LatLng, world: GameWorld, now: Date): GameProgress {
  const at = now.toISOString();
  const next = { ...progress };
  if (isNewPlace(point, progress.places)) {
    // The very first step also gets a starting area, wherever it is taken.
    if (progress.places.length === 0) next.starters = [...progress.starters, starterAround(point)];
    next.places = [...progress.places, roundPosition([point.lng, point.lat])];
  }
  for (const { id, name, polygons } of world.reserves) {
    if (!next.reserves[id] && isPointInPolygons(point, polygons)) {
      next.reserves = { ...next.reserves, [id]: { name, at } };
    }
  }
  for (const { id, name, location } of world.firepits) {
    if (!next.firepits[id] && isWithinDiscoveryRange(point, location)) {
      next.firepits = { ...next.firepits, [id]: { name, at } };
    }
  }
  const isChanged =
    next.places !== progress.places || next.reserves !== progress.reserves || next.firepits !== progress.firepits;
  return isChanged ? next : progress;
}

/** Discovers a monument. Nothing happens if the player is too far away. */
export function discoverMonument(
  progress: GameProgress,
  monument: Pick<Monument, 'id' | 'name' | 'type' | 'location'>,
  player: LatLng | null,
  weather: WeatherCategory | null,
  now: Date,
): GameProgress {
  const { id, name, type, location } = monument;
  if (progress.monuments[id] || !isWithinDiscoveryRange(player, location)) return progress;
  return {
    ...progress,
    monuments: { ...progress.monuments, [id]: { name, type, weather, at: now.toISOString() } },
  };
}

/** Hands out every badge whose condition is now met. */
export function awardBadges(progress: GameProgress, boundary: PolygonRings[], now: Date): GameProgress {
  const earned = newBadges(getStats(progress, boundary).achievements, Object.keys(progress.badges));
  if (earned.length === 0) return progress;
  const ids = earned.map(({ id }) => id);
  return {
    ...progress,
    badges: { ...progress.badges, ...Object.fromEntries(ids.map((id) => [id, now.toISOString()])) },
    unseenBadges: [...progress.unseenBadges, ...ids],
  };
}

export type CelebrationKind = 'monument' | 'reserve' | 'firepit' | 'land' | 'badge' | 'level';

/** One message in the banner that celebrates what just happened. */
export interface Celebration {
  kind: CelebrationKind;
  title: string;
  detail: string;
  xp: number;
}

const xpTitle = (xp: number): string => `+${xp} XP!`;

/** Compares two saves and lists what there is to celebrate, biggest news last. */
export function celebrate(before: GameProgress, after: GameProgress, boundary: PolygonRings[]): Celebration[] {
  const [old, now] = [getStats(before, boundary), getStats(after, boundary)];
  const added = <T extends Visit>(key: 'monuments' | 'reserves' | 'firepits'): T[] =>
    Object.entries(after[key]).flatMap(([id, visit]) => (before[key][id] ? [] : [visit as T]));
  const news: Celebration[] = [];
  const add = (kind: CelebrationKind, xp: number, detail: string, title = xpTitle(xp)) =>
    news.push({ kind, title, detail, xp });

  const land = now.xp.cells - old.xp.cells;
  if (land > 0) add('land', land, 'Ny mark utforskad');
  for (const { name } of added('firepits')) add('firepit', now.xp.firepits - old.xp.firepits, `Ny eldplats: ${name}`);
  for (const { name } of added('reserves')) add('reserve', now.xp.reserves - old.xp.reserves, `Nytt naturreservat: ${name}`);
  for (const { name } of added('monuments')) add('monument', now.xp.monuments - old.xp.monuments, `Du upptäckte: ${name}`);
  for (const badge of BADGES) {
    if (after.badges[badge.id] && !before.badges[badge.id]) {
      add('badge', badge.xp, `${badge.name} · +${badge.xp} XP`, 'Ny badge upplåst!');
    }
  }
  if (now.level.level > old.level.level) {
    add('level', 0, `Du har nått nivå ${now.level.level}`, `Ny nivå: ${now.level.title}!`);
  }
  return news;
}
