/**
 * Forests and rocks on revealed land. Trees are spread over a grid around the
 * camera whose spacing doubles as the camera backs away, so there is always a
 * forest-like number of trees on screen and never more than a few thousand.
 */
import type { Object3D } from 'three';
import { hash } from './noise';
import type { LandData } from './landData';
import { createLeafTree, createRock, createSpruce } from './models';
import { PropField } from './props';
import type { RevealMask } from './revealMask';

/** Camera distance divided by this gives the spacing between trees. */
const DENSITY = 21;
/** Radius of the planted area in camera distances. */
const RADIUS = 1.75;
const CAPACITY = 3200;

const smoothstep = (a: number, b: number, x: number): number => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/** All vegetation with one spacing. */
class Layer {
  private readonly spruces = new PropField(createSpruce(), { capacity: CAPACITY, rise: 1, sway: 1 });
  private readonly leafTrees = new PropField(createLeafTree(), { capacity: CAPACITY, rise: 1, sway: 1 });
  private readonly rocks = new PropField(createRock(), { capacity: 400, rise: 1 });
  private readonly fields = [this.spruces, this.leafTrees, this.rocks];
  private key = '';

  constructor(parent: Object3D) {
    parent.add(...this.fields.map((field) => field.mesh));
  }

  update(level: number, weight: number, x: number, z: number, distance: number, plant: () => Planting): void {
    const spacing = 2 ** level;
    const radius = distance * RADIUS;
    for (const field of this.fields) {
      field.own.uGrow.value = weight;
      field.own.uFadeRadius.value = radius;
      field.mesh.visible = weight > 0.01;
    }
    if (weight <= 0.01) return;
    // Replanted when the camera has moved a bit; the outer rim is faded out.
    const step = spacing * 6;
    const cx = Math.round(x / step) * step;
    const cz = Math.round(z / step) * step;
    const planting = plant();
    const key = `${level}:${cx}:${cz}:${planting.version}`;
    if (key !== this.key) {
      this.key = key;
      this.plant(level, spacing, cx, cz, radius + step, planting);
    }
    this.fields.forEach((field) => (field.mesh.visible = field.mesh.geometry.instanceCount !== 0));
  }

  private plant(level: number, spacing: number, cx: number, cz: number, radius: number, planting: Planting): void {
    const { land, reveal } = planting;
    this.fields.forEach((field) => field.clear());
    const reach = Math.ceil(radius / spacing);
    const [ci, cj] = [Math.round(cx / spacing), Math.round(cz / spacing)];
    for (let j = cj - reach; j <= cj + reach; j++) {
      for (let i = ci - reach; i <= ci + reach; i++) {
        const [r1, r2, r3] = [hash(i, j, level), hash(i, j, level + 50), hash(i, j, level + 90)];
        const x = (i + (r1 - 0.5) * 0.85) * spacing;
        const z = (j + (r2 - 0.5) * 0.85) * spacing;
        if (Math.hypot(x - cx, z - cz) > radius || reveal.maskAt(x, z, true) < 0.5) continue;
        const forest = land.forestAt(x, z);
        const shade = 0.82 + r1 * 0.36;
        const rotation = r2 * Math.PI * 2;
        if (forest > 0.25 + r3 * 0.55) {
          const isSpruce = hash(i, j, 7) < 0.68;
          const size = spacing * (1.05 + r2 * 0.65) * (isSpruce ? 1.1 : 0.95);
          (isSpruce ? this.spruces : this.leafTrees).push(x, z, size, rotation, shade);
        } else if (r3 > 0.965 && !land.isWater(x, z)) {
          this.rocks.push(x, z, spacing * (0.35 + r1 * 0.45), rotation, shade);
        }
      }
    }
    this.fields.forEach((field) => field.commit());
  }
}

interface Planting {
  land: LandData;
  reveal: RevealMask;
  version: number;
}

export class Scatter {
  private readonly near: Layer;
  private readonly far: Layer;

  constructor(parent: Object3D) {
    this.near = new Layer(parent);
    this.far = new Layer(parent);
  }

  /** `version` must change whenever the revealed area or the land does. */
  update(x: number, z: number, distance: number, planting: Planting): void {
    const exact = Math.log2(distance / DENSITY);
    const level = Math.floor(exact);
    const t = exact - level;
    const plant = (): Planting => planting;
    // Even levels always use the same layer, so crossing a level replants nothing.
    const [current, next] = level % 2 === 0 ? [this.near, this.far] : [this.far, this.near];
    current.update(level, 1 - smoothstep(0.3, 0.65, t), x, z, distance, plant);
    next.update(level + 1, smoothstep(0.05, 0.4, t), x, z, distance, plant);
  }
}
