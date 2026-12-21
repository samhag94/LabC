/**
 * Rasterizes lakes, reserves and trails into textures once, so that the shaders
 * can look up what kind of land any point is without testing polygons.
 */
import {
  ClampToEdgeWrapping,
  DataTexture,
  DataUtils,
  HalfFloatType,
  LinearFilter,
  RGBAFormat,
  RGFormat,
  UnsignedByteType,
} from 'three';
import type { PolygonRings } from '../../types/geo';
import type { MapWorld } from '../../types/mapBridge';
import { positionToScene, WORLD_RECT } from '../../utils/mapProjection';
import { sampleNoise } from './noise';
import { PLATEAU_M } from './shared';

const WORLD_W = WORLD_RECT.maxX - WORLD_RECT.minX;
const WORLD_H = WORLD_RECT.maxZ - WORLD_RECT.minZ;

const LAND_W = 1536;
const LAND_H = Math.round((LAND_W * WORLD_H) / WORLD_W);
/** Heights are smooth, so half the resolution is enough. */
const HEIGHT_W = LAND_W / 2;
const HEIGHT_H = LAND_H >> 1;

const PIXELS_PER_METER = LAND_W / WORLD_W;
/** Hill height in metres before exaggeration. */
const HILL_M = 44;
const WATER_LEVEL_M = -PLATEAU_M * 0.4;
/** Trails are kept free from trees over this width. */
const TRAIL_CLEARING_M = 34;

export interface LandData {
  landTexture: DataTexture;
  heightTexture: DataTexture;
  /** Height above the plateau in metres, before exaggeration. */
  heightAt(x: number, z: number): number;
  /** Forest density 0-1; 0 on water and along trails. */
  forestAt(x: number, z: number): number;
  isWater(x: number, z: number): boolean;
}

/** In-place box blur of one channel, repeated for a smooth falloff. */
function blur(data: Float32Array, width: number, height: number, radius: number, passes: number): void {
  const buffer = new Float32Array(Math.max(width, height));
  const run = (start: number, step: number, count: number): void => {
    let sum = 0;
    const read = (i: number): number => data[start + Math.min(count - 1, Math.max(0, i)) * step]!;
    for (let i = -radius; i <= radius; i++) sum += read(i);
    for (let i = 0; i < count; i++) {
      buffer[i] = sum / (radius * 2 + 1);
      sum += read(i + radius + 1) - read(i - radius);
    }
    for (let i = 0; i < count; i++) data[start + i * step] = buffer[i]!;
  };
  for (let pass = 0; pass < passes; pass++) {
    for (let y = 0; y < height; y++) run(y * width, 1, width);
    for (let x = 0; x < width; x++) run(x, width, height);
  }
}

const smoothstep = (a: number, b: number, x: number): number => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/** Reads a grid at a fractional position. */
function bilinear(data: ArrayLike<number>, w: number, h: number, u: number, v: number, stride = 1, offset = 0): number {
  const x = Math.min(w - 1.001, Math.max(0, u * w - 0.5));
  const y = Math.min(h - 1.001, Math.max(0, v * h - 0.5));
  const xi = Math.floor(x);
  const yi = Math.floor(y);
  const tx = x - xi;
  const ty = y - yi;
  const at = (i: number, j: number): number => data[((yi + j) * w + xi + i) * stride + offset]!;
  const top = at(0, 0) + (at(1, 0) - at(0, 0)) * tx;
  const bottom = at(0, 1) + (at(1, 1) - at(0, 1)) * tx;
  return top + (bottom - top) * ty;
}

/** Draws lakes in red, reserves in green and trail clearings in blue. */
function rasterize(world: MapWorld): { mask: Uint8ClampedArray; municipality: Uint8ClampedArray } {
  const canvas = document.createElement('canvas');
  canvas.width = LAND_W;
  canvas.height = LAND_H;
  const g = canvas.getContext('2d', { willReadFrequently: true })!;
  const toPixel = (position: [number, number]): [number, number] => {
    const { x, z } = positionToScene(position);
    return [(x - WORLD_RECT.minX) * PIXELS_PER_METER, (z - WORLD_RECT.minZ) * PIXELS_PER_METER];
  };
  const trace = (line: [number, number][]): void =>
    line.forEach((position, i) => {
      const [x, y] = toPixel(position);
      if (i === 0) g.moveTo(x, y);
      else g.lineTo(x, y);
    });
  const fill = (polygons: PolygonRings[], color: string): void => {
    g.fillStyle = color;
    for (const rings of polygons) {
      g.beginPath();
      rings.forEach(trace);
      g.fill('evenodd');
    }
  };

  g.fillStyle = '#000';
  g.fillRect(0, 0, LAND_W, LAND_H);
  fill(world.boundary, '#fff');
  const municipality = g.getImageData(0, 0, LAND_W, LAND_H).data;

  g.fillStyle = '#000';
  g.fillRect(0, 0, LAND_W, LAND_H);
  g.globalCompositeOperation = 'lighter';
  world.lakes.forEach((lake) => fill(lake.polygons, '#f00'));
  world.reserves.forEach((reserve) => fill(reserve.polygons, '#0f0'));
  g.strokeStyle = '#00f';
  g.lineWidth = TRAIL_CLEARING_M * PIXELS_PER_METER;
  g.lineJoin = 'round';
  g.beginPath();
  world.trails.forEach((trail) => trail.lines.forEach(trace));
  g.stroke();
  return { mask: g.getImageData(0, 0, LAND_W, LAND_H).data, municipality };
}

export function buildLandData(world: MapWorld): LandData {
  const { mask, municipality } = rasterize(world);
  const count = LAND_W * LAND_H;

  const lake = new Float32Array(count);
  const reserve = new Float32Array(count);
  for (let i = 0; i < count; i++) {
    lake[i] = mask[i * 4]! / 255;
    reserve[i] = mask[i * 4 + 1]! / 255;
  }

  // The wide lake falloff shapes shores and the drawn water lines on the map.
  const lakeWide = new Float32Array(HEIGHT_W * HEIGHT_H);
  const reserveWide = new Float32Array(HEIGHT_W * HEIGHT_H);
  for (let y = 0; y < HEIGHT_H; y++) {
    for (let x = 0; x < HEIGHT_W; x++) {
      lakeWide[y * HEIGHT_W + x] = lake[y * 2 * LAND_W + x * 2]!;
      reserveWide[y * HEIGHT_W + x] = reserve[y * 2 * LAND_W + x * 2]!;
    }
  }
  blur(lake, LAND_W, LAND_H, 1, 2);
  blur(reserve, LAND_W, LAND_H, 1, 2);
  blur(lakeWide, HEIGHT_W, HEIGHT_H, 3, 2);
  blur(reserveWide, HEIGHT_W, HEIGHT_H, 6, 2);

  const land = new Uint8Array(count * 4);
  for (let y = 0; y < LAND_H; y++) {
    const v = (y / LAND_H) * WORLD_H;
    for (let x = 0; x < LAND_W; x++) {
      const i = y * LAND_W + x;
      const u = (x / LAND_W) * WORLD_W;
      // Whole reserves are wooded with a few glades; elsewhere there are groves.
      const grove = sampleNoise(u / 3400, v / 3400, 1);
      const wooded = Math.max(
        reserve[i]! * smoothstep(0.24, 0.42, sampleNoise(u / 2100, v / 2100, 0)),
        smoothstep(0.55, 0.66, grove) * 0.85,
      );
      const clearing = mask[i * 4 + 2]! / 255;
      land[i * 4] = lake[i]! * 255;
      land[i * 4 + 1] = reserve[i]! * 255;
      land[i * 4 + 2] = wooded * (1 - smoothstep(0.05, 0.3, lake[i]!)) * (1 - clearing) * 255;
      land[i * 4 + 3] = municipality[i * 4]!;
    }
  }

  const heights = new Float32Array(HEIGHT_W * HEIGHT_H);
  const halfFloats = new Uint16Array(HEIGHT_W * HEIGHT_H * 2);
  for (let y = 0; y < HEIGHT_H; y++) {
    const v = (y / HEIGHT_H) * WORLD_H;
    for (let x = 0; x < HEIGHT_W; x++) {
      const i = y * HEIGHT_W + x;
      const u = (x / HEIGHT_W) * WORLD_W;
      const broad = smoothstep(0.3, 0.72, sampleNoise(u / 5200, v / 5200, 0));
      const detail = sampleNoise(u / 2600 + 0.37, v / 2600 + 0.11, 1);
      const hills = HILL_M * (broad * 0.65 + detail * 0.35) * (0.6 + 0.6 * reserveWide[i]!);
      const shore = smoothstep(0.02, 0.45, lakeWide[i]!);
      const water = smoothstep(0.35, 0.6, lake[y * 2 * LAND_W + x * 2]!);
      const height = hills * (1 - shore) * (1 - water) + WATER_LEVEL_M * water;
      heights[i] = height;
      halfFloats[i * 2] = DataUtils.toHalfFloat(height);
      halfFloats[i * 2 + 1] = DataUtils.toHalfFloat(lakeWide[i]!);
    }
  }

  const landTexture = new DataTexture(land, LAND_W, LAND_H, RGBAFormat, UnsignedByteType);
  const heightTexture = new DataTexture(halfFloats, HEIGHT_W, HEIGHT_H, RGFormat, HalfFloatType);
  for (const texture of [landTexture, heightTexture]) {
    texture.magFilter = texture.minFilter = LinearFilter;
    texture.wrapS = texture.wrapT = ClampToEdgeWrapping;
    texture.needsUpdate = true;
  }

  const uv = (x: number, z: number): [number, number] => [
    (x - WORLD_RECT.minX) / WORLD_W,
    (z - WORLD_RECT.minZ) / WORLD_H,
  ];
  return {
    landTexture,
    heightTexture,
    heightAt: (x, z) => bilinear(heights, HEIGHT_W, HEIGHT_H, ...uv(x, z)),
    forestAt: (x, z) => bilinear(land, LAND_W, LAND_H, ...uv(x, z), 4, 2) / 255,
    isWater: (x, z) => bilinear(land, LAND_W, LAND_H, ...uv(x, z), 4, 0) > 110,
  };
}
