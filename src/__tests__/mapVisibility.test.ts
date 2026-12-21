import monuments from '../data/fallback/monuments.json';
import type { RevealedCircle } from '../types/mapBridge';
import { fromScene, toScene } from '../utils/mapProjection';
import {
  cullToViewport,
  DISCOVERY_RANGE_M,
  firepitStyle,
  FOG_REVEAL_RADIUS_M,
  isInViewport,
  isRevealed,
  isWithinDiscoveryRange,
  monumentStyle,
  POI_MIN_ZOOM,
  rectViewport,
  revealDepth,
  shouldShowDetailedPois,
  trailStyle,
} from '../utils/mapVisibility';

const origin = fromScene({ x: 0, z: 0 });
/** A place the given number of metres east of the origin. */
const east = (meters: number) => fromScene({ x: meters, z: 0 });
const visited: RevealedCircle[] = [{ ...origin, radiusMeters: FOG_REVEAL_RADIUS_M }];

describe('fog of war', () => {
  it('reveals about 80 m around a visited place', () => {
    expect(FOG_REVEAL_RADIUS_M).toBe(80);
    expect(isRevealed(east(79), visited)).toBe(true);
    expect(isRevealed(east(81), visited)).toBe(false);
    expect(isRevealed(origin, [])).toBe(false);
  });

  it('measures depth from the nearest edge and joins overlapping circles', () => {
    expect(revealDepth(east(30), visited)).toBeCloseTo(50);
    expect(revealDepth(east(100), visited)).toBeCloseTo(-20);
    const path = [...visited, { ...east(120), radiusMeters: 80 }];
    expect(isRevealed(east(60), path)).toBe(true);
    expect(revealDepth(east(120), path)).toBeCloseTo(80);
  });
});

describe('trails and firepits', () => {
  it('are visible on undiscovered land as well, drawn on the parchment', () => {
    expect(trailStyle(isRevealed(east(5000), visited))).toBe('ink');
    expect(firepitStyle(isRevealed(east(5000), visited))).toBe('emblem');
  });

  it('turn into 3D on revealed land', () => {
    expect(trailStyle(isRevealed(origin, visited))).toBe('terrain');
    expect(firepitStyle(isRevealed(origin, visited))).toBe('campfire');
  });
});

describe('monuments', () => {
  const far = { zoom: POI_MIN_ZOOM - 0.1 };
  const near = { zoom: POI_MIN_ZOOM };

  it('are hidden when zoomed out, whatever their state', () => {
    expect(shouldShowDetailedPois(far.zoom)).toBe(false);
    for (const discovered of [true, false]) {
      for (const inRange of [true, false]) {
        expect(monumentStyle({ ...far, discovered, inRange })).toBe('hidden');
      }
    }
  });

  it('show as question marks and landmarks when zoomed in', () => {
    expect(shouldShowDetailedPois(near.zoom)).toBe(true);
    expect(monumentStyle({ ...near, discovered: false, inRange: false })).toBe('question');
    expect(monumentStyle({ ...near, discovered: false, inRange: true })).toBe('question_in_range');
    expect(monumentStyle({ ...near, discovered: true, inRange: true })).toBe('landmark');
  });

  it('can be discovered within 50 m, which is closer than the fog lifts', () => {
    expect(DISCOVERY_RANGE_M).toBe(50);
    expect(DISCOVERY_RANGE_M).toBeLessThan(FOG_REVEAL_RADIUS_M);
    expect(isWithinDiscoveryRange(origin, east(49))).toBe(true);
    expect(isWithinDiscoveryRange(origin, east(51))).toBe(false);
    // Revealed, but still too far away to discover.
    expect(isRevealed(east(65), visited)).toBe(true);
    expect(isWithinDiscoveryRange(origin, east(65))).toBe(false);
    expect(isWithinDiscoveryRange(null, origin)).toBe(false);
  });
});

describe('viewport culling', () => {
  const view = rectViewport({ x: 100, z: 200 }, 400, 200);

  it('tests points against the edges and the margin', () => {
    expect(isInViewport({ x: 100, z: 200 }, view)).toBe(true);
    expect(isInViewport({ x: 299, z: 299 }, view)).toBe(true);
    expect(isInViewport({ x: 310, z: 200 }, view)).toBe(false);
    expect(isInViewport({ x: 310, z: 200 }, view, 20)).toBe(true);
  });

  it('works for the trapezoid of a tilted camera in either winding order', () => {
    const tilted = [{ x: -500, z: -800 }, { x: 500, z: -800 }, { x: 100, z: 100 }, { x: -100, z: 100 }];
    for (const viewport of [tilted, [...tilted].reverse()]) {
      expect(isInViewport({ x: 400, z: -750 }, viewport)).toBe(true);
      expect(isInViewport({ x: 400, z: 50 }, viewport)).toBe(false);
    }
  });

  it('keeps the nearest items when there are too many', () => {
    const items = [40, 10, 30, 20].map((x) => ({ x, z: 0 }));
    const all = rectViewport({ x: 0, z: 0 }, 1000, 1000);
    expect(cullToViewport(items, all)).toHaveLength(4);
    expect(cullToViewport(items, all, { limit: 2, focus: { x: 0, z: 0 } }).map(({ x }) => x)).toEqual([10, 20]);
  });

  it('draws only a small part of all monuments in a normal view', () => {
    const spots = monuments.data.map(({ location }) => toScene(location));
    const gommaren = toScene({ lat: 59.2527, lng: 17.9245 });
    const visible = cullToViewport(spots, rectViewport(gommaren, 1200, 2400));
    expect(visible.length).toBeGreaterThan(0);
    expect(visible.length).toBeLessThan(spots.length / 10);
  });
});
