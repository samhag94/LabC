/** The low-poly models: vegetation, landmarks, campfire and the explorer. */
import type { BufferGeometry } from 'three';
import type { LandmarkKind } from '../../types/mapBridge';
import { PropBuilder } from './props';

const STONE = 0xa9a79c;
const STONE_DARK = 0x82817a;
const STONE_LIGHT = 0xc9c5b6;
const WOOD = 0x8a5a34;
const WOOD_DARK = 0x5e3b22;
const GRASS = 0x6fae48;
const GOLD = 0xf2c14e;
const RED = 0xc8402f;

const circle = (count: number, radius: number): { x: number; z: number; angle: number }[] =>
  Array.from({ length: count }, (_, i) => {
    const angle = (i / count) * Math.PI * 2;
    return { x: Math.cos(angle) * radius, z: Math.sin(angle) * radius, angle };
  });

export const createSpruce = (): BufferGeometry =>
  new PropBuilder()
    .trunk(0.05, 0.16, { at: [0, 0.08, 0], color: WOOD_DARK })
    .cone(0.27, 0.42, 6, { at: [0, 0.33, 0], color: 0x1f6b3a })
    .cone(0.21, 0.36, 6, { at: [0, 0.55, 0], rotate: [0, 0.5, 0], color: 0x2a8046 })
    .cone(0.14, 0.32, 6, { at: [0, 0.8, 0], rotate: [0, 1, 0], color: 0x3b9a54 })
    .build();

export const createLeafTree = (): BufferGeometry =>
  new PropBuilder()
    .trunk(0.06, 0.4, { at: [0, 0.2, 0], color: WOOD })
    .ball(0.27, { at: [0, 0.6, 0], scale: [1, 1.05, 1], color: 0x6cbf45 })
    .ball(0.18, { at: [0.13, 0.76, 0.05], color: 0x8ad158 })
    .build();

export const createRock = (): BufferGeometry =>
  new PropBuilder()
    .rock(0.42, { at: [0, 0.2, 0], scale: [1.1, 0.8, 0.9], color: STONE })
    .rock(0.22, { at: [0.42, 0.1, 0.12], color: STONE_DARK })
    .build();

/** Stones and logs with flames; the fire itself is drawn as glowing cones. */
export function createCampfire(): BufferGeometry {
  const fire = new PropBuilder();
  circle(8, 0.42).forEach(({ x, z, angle }) =>
    fire.rock(0.12, { at: [x, 0.07, z], rotate: [angle, angle, 0], color: STONE_DARK }),
  );
  circle(4, 0.12).forEach(({ x, z, angle }) =>
    fire.cylinder(0.05, 0.05, 0.6, 5, { at: [x, 0.2, z], rotate: [0.9 * Math.sin(angle), 0, -0.9 * Math.cos(angle)], color: WOOD_DARK }),
  );
  return fire
    .cone(0.25, 0.72, 6, { at: [0, 0.5, 0], color: 0xff7a1c, glow: 1 })
    .cone(0.16, 0.56, 5, { at: [0.12, 0.42, 0.08], color: 0xff9d2a, glow: 1 })
    .cone(0.15, 0.5, 5, { at: [-0.12, 0.4, -0.05], color: 0xff5a1a, glow: 1 })
    .cone(0.12, 0.42, 5, { at: [0, 0.4, 0.14], color: 0xffe27a, glow: 1 })
    .build();
}

const LANDMARKS: Record<LandmarkKind, () => PropBuilder> = {
  /** Upright stone with a red-painted serpent, as the runestones once had. */
  runestone: () => {
    const p = new PropBuilder()
      .cylinder(0.4, 0.46, 0.08, 8, { at: [0, 0.04, 0], color: GRASS })
      .cylinder(0.2, 0.27, 0.62, 6, { at: [0, 0.38, 0], scale: [1, 1, 0.45], color: STONE })
      .cone(0.2, 0.26, 6, { at: [0, 0.82, 0], scale: [1, 1, 0.45], color: STONE_LIGHT })
      .rock(0.09, { at: [0.33, 0.1, 0.1], color: STONE_DARK });
    for (const side of [1, -1]) {
      p.box(0.24, 0.035, 0.02, { at: [0, 0.68, 0.108 * side], color: RED })
        .box(0.035, 0.4, 0.02, { at: [-0.12, 0.5, 0.115 * side], color: RED })
        .box(0.035, 0.4, 0.02, { at: [0.12, 0.5, 0.115 * side], color: RED })
        .box(0.03, 0.22, 0.02, { at: [0, 0.5, 0.118 * side], color: RED })
        .box(0.12, 0.03, 0.02, { at: [0.03, 0.54, 0.118 * side], rotate: [0, 0, 0.7], color: RED });
    }
    return p;
  },
  stone_circle: () => {
    const p = new PropBuilder()
      .cylinder(0.5, 0.56, 0.07, 10, { at: [0, 0.035, 0], color: GRASS })
      .cylinder(0.09, 0.12, 0.62, 5, { at: [0, 0.36, 0], scale: [1, 1, 0.7], color: STONE_LIGHT })
      .cylinder(0.05, 0.09, 0.05, 5, { at: [0, 0.69, 0], scale: [1, 1, 0.7], color: STONE });
    circle(9, 0.4).forEach(({ x, z, angle }, i) =>
      p.rock(0.09, { at: [x, 0.13, z], rotate: [angle, i, 0], scale: [1, 1.3 + (i % 3) * 0.35, 1], color: i % 2 ? STONE : STONE_DARK }),
    );
    return p;
  },
  mound: () => {
    const p = new PropBuilder()
      .add(new PropBuilder().ball(0.5, { color: GRASS }).build(), { at: [0, 0.02, 0], scale: [1.05, 0.75, 1.05], color: GRASS })
      .cylinder(0.05, 0.08, 0.42, 5, { at: [0, 0.55, 0], color: STONE_LIGHT })
      .rock(0.08, { at: [0, 0.8, 0], color: STONE });
    circle(10, 0.52).forEach(({ x, z, angle }) => p.rock(0.075, { at: [x, 0.05, z], rotate: [angle, 0, angle], color: STONE }));
    return p;
  },
  fort: () => {
    const p = new PropBuilder()
      .cylinder(0.48, 0.58, 0.16, 8, { at: [0, 0.08, 0], color: STONE_DARK })
      .cylinder(0.19, 0.24, 0.56, 7, { at: [0, 0.42, 0], color: STONE_LIGHT })
      .cylinder(0.25, 0.21, 0.1, 7, { at: [0, 0.72, 0], color: STONE })
      .box(0.11, 0.18, 0.03, { at: [0, 0.25, 0.23], color: WOOD_DARK })
      .cylinder(0.012, 0.012, 0.3, 4, { at: [0, 0.92, 0], color: WOOD_DARK })
      .box(0.2, 0.11, 0.015, { at: [0.11, 1, 0], color: RED });
    circle(7, 0.22).forEach(({ x, z, angle }) => p.box(0.08, 0.08, 0.06, { at: [x, 0.8, z], rotate: [0, -angle, 0], color: STONE }));
    circle(6, 0.44).forEach(({ x, z, angle }) =>
      p.box(0.3, 0.2, 0.08, { at: [x, 0.24, z], rotate: [0, Math.PI / 2 - angle, 0], color: STONE }),
    );
    return p;
  },
  house: () =>
    new PropBuilder()
      .cylinder(0.52, 0.56, 0.07, 8, { at: [0, 0.035, 0], color: GRASS })
      .box(0.6, 0.32, 0.42, { at: [0, 0.23, 0], color: RED })
      .cylinder(0.34, 0.34, 0.66, 3, { at: [0, 0.48, 0], rotate: [Math.PI / 2, 0, Math.PI / 2], scale: [1, 1, 0.72], color: WOOD_DARK })
      .box(0.11, 0.3, 0.11, { at: [0.16, 0.74, 0], color: STONE })
      .box(0.12, 0.2, 0.02, { at: [0, 0.17, 0.215], color: 0xf4ead2 })
      .box(0.1, 0.1, 0.02, { at: [0.2, 0.26, 0.215], color: GOLD, glow: 0.6 })
      .box(0.1, 0.1, 0.02, { at: [-0.2, 0.26, 0.215], color: GOLD, glow: 0.6 }),
  camp: () =>
    new PropBuilder()
      .cylinder(0.52, 0.56, 0.06, 8, { at: [0, 0.03, 0], color: GRASS })
      .cone(0.36, 0.72, 7, { at: [-0.06, 0.42, 0], color: 0xd9b77e })
      .cone(0.1, 0.2, 7, { at: [-0.06, 0.8, 0], color: WOOD_DARK })
      .cylinder(0.012, 0.012, 0.34, 4, { at: [-0.02, 0.88, 0], rotate: [0, 0, 0.35], color: WOOD })
      .cylinder(0.012, 0.012, 0.34, 4, { at: [-0.1, 0.88, 0], rotate: [0, 0, -0.35], color: WOOD })
      .cone(0.12, 0.34, 3, { at: [-0.04, 0.24, 0.27], color: WOOD_DARK })
      .rock(0.07, { at: [0.38, 0.09, 0.2], color: STONE })
      .cone(0.07, 0.2, 5, { at: [0.36, 0.18, 0.18], color: 0xff8c2a, glow: 1 }),
  cairn: () =>
    new PropBuilder()
      .cylinder(0.42, 0.48, 0.07, 8, { at: [0, 0.035, 0], color: GRASS })
      .rock(0.27, { at: [0, 0.18, 0], scale: [1.15, 0.7, 1.1], color: STONE_DARK })
      .rock(0.2, { at: [0.02, 0.4, 0], scale: [1.1, 0.7, 1], rotate: [0, 1, 0], color: STONE })
      .rock(0.14, { at: [-0.01, 0.57, 0], scale: [1.1, 0.75, 1], rotate: [0, 2, 0], color: STONE_LIGHT })
      .cylinder(0.014, 0.014, 0.75, 4, { at: [0.24, 0.42, 0], color: WOOD_DARK })
      .box(0.24, 0.17, 0.015, { at: [0.36, 0.7, 0], color: GOLD }),
};

export const LANDMARK_KINDS = Object.keys(LANDMARKS) as LandmarkKind[];
export const createLandmark = (kind: LandmarkKind): BufferGeometry => LANDMARKS[kind]().build();

/** An explorer with hat, cloak and a glowing lantern on a staff. Faces north. */
export const createExplorer = (): BufferGeometry =>
  new PropBuilder()
    .cylinder(0.07, 0.08, 0.14, 5, { at: [-0.08, 0.07, 0], color: WOOD_DARK })
    .cylinder(0.07, 0.08, 0.14, 5, { at: [0.08, 0.07, 0], color: WOOD_DARK })
    .cone(0.29, 0.58, 8, { at: [0, 0.4, 0], color: RED })
    .cylinder(0.12, 0.16, 0.08, 8, { at: [0, 0.6, 0], color: GOLD })
    .ball(0.145, { at: [0, 0.73, 0], color: 0xf3c9a0 })
    .cylinder(0.27, 0.27, 0.035, 10, { at: [0, 0.82, 0], color: WOOD })
    .cylinder(0.1, 0.15, 0.15, 8, { at: [0, 0.9, 0], color: WOOD })
    .cylinder(0.153, 0.156, 0.04, 8, { at: [0, 0.855, 0], color: RED })
    .box(0.2, 0.24, 0.13, { at: [0, 0.48, 0.22], color: 0x4f7a3a })
    .cylinder(0.018, 0.018, 0.92, 5, { at: [0.33, 0.46, -0.06], color: WOOD_DARK })
    .ball(0.075, { at: [0.33, 0.97, -0.06], color: 0xffdf6b, glow: 0.7 })
    .build();
