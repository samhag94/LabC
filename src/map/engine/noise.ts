/** Deterministic noise: the same map is generated on every phone and launch. */
import { DataTexture, LinearFilter, LinearMipmapLinearFilter, RepeatWrapping, RGBAFormat } from 'three';

const SIZE = 256;

/** Pseudo-random number in 0-1 from two integers and a seed. */
export function hash(x: number, y: number, seed = 0): number {
  let h = Math.imul(x | 0, 374761393) ^ Math.imul(y | 0, 668265263) ^ Math.imul(seed + 1, 1274126177);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

const smooth = (t: number): number => t * t * (3 - 2 * t);

/** Tileable value noise with `period` lattice cells. */
function lattice(x: number, y: number, period: number, seed: number): number {
  const xi = Math.floor(x);
  const yi = Math.floor(y);
  const tx = smooth(x - xi);
  const ty = smooth(y - yi);
  const at = (i: number, j: number): number => hash((xi + i) % period, (yi + j) % period, seed);
  const top = at(0, 0) + (at(1, 0) - at(0, 0)) * tx;
  const bottom = at(0, 1) + (at(1, 1) - at(0, 1)) * tx;
  return top + (bottom - top) * ty;
}

/** Channels: R soft clouds, G medium, B fine grain, A white noise. */
const pixels = new Uint8Array(SIZE * SIZE * 4);
for (let y = 0; y < SIZE; y++) {
  for (let x = 0; x < SIZE; x++) {
    const u = x / SIZE;
    const v = y / SIZE;
    const fbm = (base: number, seed: number): number =>
      lattice(u * base, v * base, base, seed) * 0.5 +
      lattice(u * base * 2, v * base * 2, base * 2, seed + 1) * 0.3 +
      lattice(u * base * 4, v * base * 4, base * 4, seed + 2) * 0.2;
    const i = (y * SIZE + x) * 4;
    pixels[i] = fbm(4, 1) * 255;
    pixels[i + 1] = fbm(8, 5) * 255;
    pixels[i + 2] = fbm(32, 9) * 255;
    pixels[i + 3] = hash(x, y, 13) * 255;
  }
}

export function createNoiseTexture(): DataTexture {
  const texture = new DataTexture(pixels, SIZE, SIZE, RGBAFormat);
  texture.wrapS = texture.wrapT = RepeatWrapping;
  texture.magFilter = LinearFilter;
  texture.minFilter = LinearMipmapLinearFilter;
  texture.generateMipmaps = true;
  texture.needsUpdate = true;
  return texture;
}

/** Bilinear sample of one channel; u and v repeat. Returns 0-1. */
export function sampleNoise(u: number, v: number, channel: 0 | 1 | 2 | 3): number {
  const x = (u - Math.floor(u)) * SIZE;
  const y = (v - Math.floor(v)) * SIZE;
  const xi = Math.floor(x);
  const yi = Math.floor(y);
  const tx = x - xi;
  const ty = y - yi;
  const at = (i: number, j: number): number =>
    pixels[(((yi + j) & (SIZE - 1)) * SIZE + ((xi + i) & (SIZE - 1))) * 4 + channel]!;
  const top = at(0, 0) + (at(1, 0) - at(0, 0)) * tx;
  const bottom = at(0, 1) + (at(1, 1) - at(0, 1)) * tx;
  return (top + (bottom - top) * ty) / 255;
}
