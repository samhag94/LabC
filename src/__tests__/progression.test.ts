import type { WeatherCategory } from '../types/geo';
import {
  BADGES, badgeProgress, calculateXp, getLevel, LEVEL_TITLES, monumentXp, newBadges, xpForLevel, type Achievements,
} from '../utils/progression';

const done = (changes: Partial<Achievements> = {}): Achievements => ({
  totalSteps: 0, monuments: [], cells: 0, explorationShare: 0, reserves: 0, firepits: 0, ...changes,
});
const found = (type: string, weather: WeatherCategory | null = null) => ({ type, weather });
const unlocked = (changes: Partial<Achievements>) => newBadges(done(changes), []).map(({ name }) => name);

describe('XP', () => {
  it('gives extra for runestones and hill forts', () => {
    expect(monumentXp('Boplats')).toBe(100);
    expect(monumentXp('Runristning')).toBe(150);
    expect(monumentXp('Fornborg')).toBe(150);
  });

  it('adds up everything that has been done', () => {
    const achievements = done({
      totalSteps: 1250, monuments: [found('Boplats'), found('Fornborg')], cells: 7, reserves: 2, firepits: 1,
    });
    expect(calculateXp(achievements, ['forsta-fyndet', 'okand-badge'])).toEqual({
      monuments: 250, steps: 60, cells: 70, reserves: 300, firepits: 50, badges: 50, total: 780,
    });
  });

  it('rewards full hundreds of steps, whatever pieces they came in', () => {
    const steps = (totalSteps: number) => calculateXp(done({ totalSteps }), []).total;
    expect([0, 99, 100, 199, 200].map(steps)).toEqual([0, 0, 5, 5, 10]);
  });
});

describe('levels', () => {
  it('starts as Nyfiken Vandrare and changes exactly at the limit', () => {
    expect(getLevel(0)).toEqual({ level: 1, title: 'Nyfiken Vandrare', currentXp: 0, neededXp: 150 });
    expect(getLevel(149).level).toBe(1);
    expect(getLevel(150)).toEqual({ level: 2, title: 'Stigfinnare', currentXp: 0, neededXp: 250 });
    for (let level = 1; level <= 40; level++) {
      expect(getLevel(xpForLevel(level)).level).toBe(level);
      expect(getLevel(xpForLevel(level + 1) - 1).level).toBe(level);
    }
  });

  it('has ten different titles and keeps the last one', () => {
    expect(new Set(LEVEL_TITLES).size).toBe(10);
    expect(getLevel(xpForLevel(10)).title).toBe('Legendarisk Kartritare');
    expect(getLevel(1_000_000)).toMatchObject({ title: 'Legendarisk Kartritare' });
  });
});

describe('badges', () => {
  it('has unique ids and a bonus of 50 to 200 XP', () => {
    expect(new Set(BADGES.map(({ id }) => id)).size).toBe(BADGES.length);
    for (const { xp } of BADGES) {
      expect(xp).toBeGreaterThanOrEqual(50);
      expect(xp).toBeLessThanOrEqual(200);
    }
    expect(unlocked({})).toEqual([]);
  });

  it.each<[string, Partial<Achievements>, Partial<Achievements>]>([
    ['Första kilometern', { totalSteps: 999 }, { totalSteps: 1000 }],
    ['Stigvandrare', { totalSteps: 4999 }, { totalSteps: 5000 }],
    ['Långvandrare', { totalSteps: 14999 }, { totalSteps: 15000 }],
    ['Första fyndet', {}, { monuments: [found('Boplats')] }],
    ['Historiejägare', { monuments: Array(4).fill(found('Hög')) }, { monuments: Array(5).fill(found('Hög')) }],
    ['Fornminnesmästare', { monuments: Array(14).fill(found('Hög')) }, { monuments: Array(15).fill(found('Hög')) }],
    ['Runläsare', { monuments: [found('Fornborg')] }, { monuments: [found('Runristning')] }],
    ['Borgerövrare', { monuments: [found('Runristning')] }, { monuments: [found('Fornborg')] }],
    ['Skogsvän', {}, { reserves: 1 }],
    ['Reservatsamlare', { reserves: 2 }, { reserves: 3 }],
    ['Lägereldsfantast', { firepits: 2 }, { firepits: 3 }],
    ['Kartritare', { explorationShare: 0.0099 }, { explorationShare: 0.01 }],
    ['Väderbiten', { monuments: [found('Hög', 'cloudy'), found('Hög')] }, { monuments: [found('Hög', 'rain')] }],
  ])('unlocks %s at the right moment', (name, before, after) => {
    expect(unlocked(before)).not.toContain(name);
    expect(unlocked(after)).toContain(name);
  });

  it('unlocks Väderbiten in all kinds of rain and snow', () => {
    for (const weather of ['rain', 'heavy_rain', 'snow', 'thunder'] as const) {
      expect(unlocked({ monuments: [found('Boplats', weather)] })).toContain('Väderbiten');
    }
  });

  it('is handed out once and shows the way there', () => {
    expect(newBadges(done({ reserves: 1 }), ['skogsvan'])).toEqual([]);
    const steps = BADGES.find(({ id }) => id === 'stigvandrare')!;
    expect(badgeProgress(steps, done({ totalSteps: 1250 }))).toBe(0.25);
    expect(badgeProgress(steps, done({ totalSteps: 90_000 }))).toBe(1);
  });
});
