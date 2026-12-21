import { HUDDINGE_CENTER, HUDDINGE_SPOTS } from '../constants/huddinge';
import { haversineDistance } from '../utils/coordinates';
import {
  clampToWorld,
  clampZoom,
  distanceToZoom,
  fromScene,
  MAX_ZOOM,
  MIN_ZOOM,
  normalizeBearing,
  positionToScene,
  sceneDistance,
  toScene,
  WORLD_RECT,
  zoomToDistance,
} from '../utils/mapProjection';

describe('WGS84 and scene metres', () => {
  it('has its origin in Huddinge centrum, x to the east and z to the south', () => {
    expect(sceneDistance(toScene(HUDDINGE_CENTER), { x: 0, z: 0 })).toBe(0);
    const northEast = toScene({ lat: HUDDINGE_CENTER.lat + 0.01, lng: HUDDINGE_CENTER.lng + 0.01 });
    expect(northEast.x).toBeGreaterThan(0);
    expect(northEast.z).toBeLessThan(0);
  });

  it('converts there and back without loss', () => {
    for (const { location } of HUDDINGE_SPOTS) {
      const back = fromScene(toScene(location));
      expect(back.lat).toBeCloseTo(location.lat, 9);
      expect(back.lng).toBeCloseTo(location.lng, 9);
    }
  });

  it('agrees with great-circle distances across the municipality', () => {
    for (const a of HUDDINGE_SPOTS) {
      for (const b of HUDDINGE_SPOTS) {
        const exact = haversineDistance(a.location, b.location);
        const onMap = sceneDistance(toScene(a.location), toScene(b.location));
        expect(Math.abs(onMap - exact)).toBeLessThanOrEqual(exact * 0.002);
      }
    }
  });

  it('reads GeoJSON positions as longitude first', () => {
    expect(positionToScene([18.03, 59.2])).toEqual(toScene({ lat: 59.2, lng: 18.03 }));
  });

  it('keeps the camera on the map sheet', () => {
    expect(clampToWorld({ x: 1e6, z: -1e6 })).toEqual({ x: WORLD_RECT.maxX, z: WORLD_RECT.minZ });
    expect(clampToWorld({ x: 10, z: 20 })).toEqual({ x: 10, z: 20 });
  });
});

describe('zoom', () => {
  it('halves the camera distance for each level', () => {
    expect(zoomToDistance(14) / zoomToDistance(15)).toBeCloseTo(2);
    expect(distanceToZoom(zoomToDistance(13.4))).toBeCloseTo(13.4);
  });

  it('is limited to useful levels', () => {
    expect(clampZoom(2)).toBe(MIN_ZOOM);
    expect(clampZoom(25)).toBe(MAX_ZOOM);
    expect(clampZoom(14)).toBe(14);
  });

  it('normalizes bearings to 0-360', () => {
    expect(normalizeBearing(-90)).toBe(270);
    expect(normalizeBearing(725)).toBe(5);
  });
});
