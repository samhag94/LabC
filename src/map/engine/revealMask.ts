/**
 * Fog of war as a texture with the signed distance to revealed land. Storing
 * distances instead of on/off keeps the edges smooth at any zoom, and blending
 * the old state into the new one makes the land grow outwards when discovered.
 */
import { DataTexture, LinearFilter, RGFormat, UnsignedByteType } from 'three';
import type { RevealedCircle } from '../../types/mapBridge';
import { toScene, WORLD_RECT } from '../../utils/mapProjection';
import { sampleNoise } from './noise';
import { REVEAL_BAND_M, REVEAL_RANGE_M, uniforms } from './shared';

const WIDTH = 2048;
const WORLD_W = WORLD_RECT.maxX - WORLD_RECT.minX;
const WORLD_H = WORLD_RECT.maxZ - WORLD_RECT.minZ;
const HEIGHT = Math.round((WIDTH * WORLD_H) / WORLD_W);
const METERS_PER_PIXEL = WORLD_W / WIDTH;

const ANIMATION_S = 1.6;
/** The edge wavers this much so that circles do not look mechanical. */
const WOBBLE_M = 9;

const circleKey = (c: RevealedCircle): string => `${c.lat},${c.lng},${c.radiusMeters}`;

export class RevealMask {
  readonly texture: DataTexture;
  private readonly data = new Uint8Array(WIDTH * HEIGHT * 2);
  private drawn = new Set<string>();
  private isFirst = true;

  constructor() {
    this.texture = new DataTexture(this.data, WIDTH, HEIGHT, RGFormat, UnsignedByteType);
    this.texture.magFilter = this.texture.minFilter = LinearFilter;
    this.texture.unpackAlignment = 1;
    this.texture.needsUpdate = true;
  }

  /** Returns true if the revealed area changed. */
  update(circles: readonly RevealedCircle[]): boolean {
    const keys = new Set(circles.map(circleKey));
    const added = circles.filter((circle) => !this.drawn.has(circleKey(circle)));
    const removed = [...this.drawn].some((key) => !keys.has(key));
    if (added.length === 0 && !removed) return false;

    const { data } = this;
    for (let i = 0; i < data.length; i += 2) {
      data[i] = data[i + 1]!;
      if (removed) data[i + 1] = 0;
    }
    for (const circle of removed ? circles : added) this.draw(circle);
    this.drawn = keys;
    this.texture.needsUpdate = true;
    // The first state is not a discovery, so it is shown without animation.
    uniforms.uRevealMix.value = this.isFirst ? 1 : 0;
    this.isFirst = false;
    return true;
  }

  private draw(circle: RevealedCircle): void {
    const center = toScene(circle);
    const cx = (center.x - WORLD_RECT.minX) / METERS_PER_PIXEL;
    const cy = (center.z - WORLD_RECT.minZ) / METERS_PER_PIXEL;
    const reach = Math.ceil((circle.radiusMeters + REVEAL_RANGE_M) / METERS_PER_PIXEL) + 1;
    const wobble = Math.min(WOBBLE_M, circle.radiusMeters * 0.1);
    for (let y = Math.max(0, Math.floor(cy) - reach); y <= Math.min(HEIGHT - 1, cy + reach); y++) {
      for (let x = Math.max(0, Math.floor(cx) - reach); x <= Math.min(WIDTH - 1, cx + reach); x++) {
        const distance = Math.hypot(x + 0.5 - cx, y + 0.5 - cy) * METERS_PER_PIXEL;
        const noise = (sampleNoise(x / 90, y / 90, 1) - 0.5) * 2 * wobble;
        const depth = circle.radiusMeters - distance + noise;
        const value = Math.max(0, Math.min(255, (0.5 + depth / (REVEAL_RANGE_M * 2)) * 255));
        const i = (y * WIDTH + x) * 2 + 1;
        if (value > this.data[i]!) this.data[i] = value;
      }
    }
  }

  animate(dt: number): void {
    const mix = uniforms.uRevealMix;
    if (mix.value < 1) mix.value = Math.min(1, mix.value + dt / ANIMATION_S);
  }

  /** Same as `revealMask()` in the shaders. `settled` ignores the animation. */
  maskAt(x: number, z: number, settled = false): number {
    const px = Math.round((x - WORLD_RECT.minX) / METERS_PER_PIXEL - 0.5);
    const py = Math.round((z - WORLD_RECT.minZ) / METERS_PER_PIXEL - 0.5);
    if (px < 0 || py < 0 || px >= WIDTH || py >= HEIGHT) return 0;
    const i = (py * WIDTH + px) * 2;
    const mix = settled ? 1 : uniforms.uRevealMix.value;
    const value = (this.data[i]! * (1 - mix) + this.data[i + 1]! * mix) / 255;
    const t = Math.min(1, Math.max(0, ((value - 0.5) * REVEAL_RANGE_M * 2) / REVEAL_BAND_M));
    return t * t * (3 - 2 * t);
  }
}
