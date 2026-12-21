/**
 * Monuments and firepits. What is shown is decided by the tested rules in
 * `mapVisibility`; this file only draws the result and answers taps.
 */
import type { Object3D } from 'three';
import type { LatLng } from '../../types/geo';
import type { MapFirepit, MapMonument, MapWorld, PlayerState, RevealedCircle } from '../../types/mapBridge';
import { sceneDistance, toScene, type ScenePoint } from '../../utils/mapProjection';
import {
  cullToViewport,
  firepitStyle,
  isRevealed,
  isWithinDiscoveryRange,
  monumentStyle,
  shouldShowDetailedPois,
} from '../../utils/mapVisibility';
import { BillboardField } from './billboards';
import type { CameraRig } from './cameraRig';
import { hash } from './noise';
import { createCampfire, createLandmark, LANDMARK_KINDS } from './models';
import { PropField } from './props';
import { createBeam, createCrest, createFlameEmblem, createGlow } from './sprites';

/** More than this would only be clutter. The nearest ones win. */
const MAX_MONUMENTS = 140;
/** A finger covers about this many CSS pixels. */
const TAP_RADIUS_PX = 30;

/** Heights on screen in CSS pixels. */
const QUESTION_PX = 38;
const LANDMARK_PX = 72;

interface MonumentSpot extends ScenePoint {
  source: MapMonument;
}
interface FirepitSpot extends ScenePoint {
  source: MapFirepit;
  lit: boolean;
}

export interface TapTarget {
  id: string;
  kind: 'monument' | 'firepit';
  location: LatLng;
}

export class Markers {
  private monuments: MonumentSpot[] = [];
  private firepits: FirepitSpot[] = [];
  private shown: MonumentSpot[] = [];
  private discovered = new Set<string>();
  private player: PlayerState | null = null;
  /** 0-1 while monuments pop up at the zoom threshold. */
  private appear = 0;
  private flamePixels = 30;

  private readonly crest = createCrest(false);
  private readonly questions = new BillboardField({ texture: this.crest, pixels: QUESTION_PX, capacity: MAX_MONUMENTS, renderOrder: 12 });
  private readonly nearby = new BillboardField({ texture: createCrest(true), pixels: 56, capacity: 40, pulse: 1, renderOrder: 15 });
  private readonly emblems = new BillboardField({ texture: createFlameEmblem(), pixels: 30, capacity: 400, renderOrder: 11 });
  private readonly halos = new BillboardField({
    texture: createGlow(), pixels: 130, capacity: 40, additive: true, tint: [0.72, 0.5, 0.12], pulse: 1.6, renderOrder: 13,
  });
  private readonly beams = new BillboardField({
    texture: createBeam(), pixels: 190, capacity: 40, additive: true, tint: [0.85, 0.66, 0.26], pulse: 0.5, renderOrder: 14,
  });
  private readonly fireGlow = new BillboardField({
    texture: createGlow(), pixels: 96, capacity: 400, additive: true, tint: [0.62, 0.28, 0.07], flicker: 1, renderOrder: 9,
  });
  private readonly campfires = new PropField(createCampfire(), { capacity: 400, minPixels: 30, snowCap: 0.4, bias: 0.02, renderOrder: 3 });
  private readonly landmarks = new Map(
    LANDMARK_KINDS.map((kind) => [
      kind,
      new PropField(createLandmark(kind), { capacity: MAX_MONUMENTS, minPixels: LANDMARK_PX, snowCap: 0.8, bias: 0.025, renderOrder: 3 }),
    ]),
  );

  constructor(parent: Object3D) {
    const billboards = [this.questions, this.nearby, this.emblems, this.halos, this.beams, this.fireGlow];
    parent.add(...billboards.map((field) => field.mesh), this.campfires.mesh);
    this.landmarks.forEach((field) => parent.add(field.mesh));
  }

  /** Number of monuments on screen, for the `CAMERA_CHANGED` message. */
  get visibleCount(): number {
    return this.shown.length;
  }

  setWorld(world: MapWorld): void {
    this.monuments = world.monuments.map((source) => ({ source, ...toScene(source.location) }));
    this.firepits = world.firepits.map((source) => ({ source, lit: false, ...toScene(source.location) }));
  }

  setPlayer(player: PlayerState | null): void {
    this.player = player;
  }

  setDiscovered(ids: readonly string[], circles: readonly RevealedCircle[]): void {
    this.discovered = new Set(ids);
    for (const spot of this.firepits) spot.lit = firepitStyle(isRevealed(spot.source.location, circles)) === 'campfire';
    this.refreshFirepits();
  }

  /** Firepits are never culled by zoom or fog; that is a rule of the map. */
  private refreshFirepits(): void {
    [this.emblems, this.campfires, this.fireGlow].forEach((field) => field.clear());
    for (const { x, z, lit, source } of this.firepits) {
      if (lit) {
        this.campfires.push(x, z, 5, hash(x, z) * 6);
        this.fireGlow.push(x, z, 1, -0.38);
      } else {
        this.emblems.push(x, z, 1, source.id ? -0.5 : 0);
      }
    }
    [this.emblems, this.campfires, this.fireGlow].forEach((field) => field.commit());
  }

  /** Chooses which monuments to draw. Called a few times per second. */
  refresh(rig: CameraRig): void {
    const { zoom } = rig.view;
    this.shown = shouldShowDetailedPois(zoom)
      ? cullToViewport(this.monuments, rig.viewport(), {
          margin: rig.distance * 0.06,
          limit: MAX_MONUMENTS,
          focus: rig.view,
        })
      : [];
    // Far ones first, so that near markers are drawn on top.
    const eye = { x: rig.camera.position.x, z: rig.camera.position.z };
    this.shown.sort((a, b) => sceneDistance(b, eye) - sceneDistance(a, eye));

    const fields = [this.questions, this.nearby, this.halos, this.beams, ...this.landmarks.values()];
    fields.forEach((field) => field.clear());
    for (const { x, z, source } of this.shown) {
      const style = monumentStyle({
        zoom,
        discovered: this.discovered.has(source.id),
        inRange: isWithinDiscoveryRange(this.player, source.location),
      });
      if (style === 'landmark') {
        this.landmarks.get(source.landmark)?.push(x, z, 9, (hash(x, z) - 0.5) * 0.9);
      } else if (style === 'question_in_range') {
        this.nearby.push(x, z, 1, 0.12);
        this.halos.push(x, z, 1, -0.38);
        this.beams.push(x, z);
      } else {
        this.questions.push(x, z);
      }
    }
    fields.forEach((field) => field.commit());
  }

  animate(dt: number, zoom: number): void {
    const target = shouldShowDetailedPois(zoom) ? 1 : 0;
    this.appear = target ? Math.min(1, this.appear + dt * 3.5) : 0;
    const t = this.appear;
    // Slight overshoot gives a playful pop.
    const grow = t * (1 + 0.45 * Math.sin(t * Math.PI));
    [this.questions, this.nearby].forEach((field) => (field.own.uGrow.value = grow));
    this.landmarks.forEach((field) => (field.own.uGrow.value = grow));
    // Smaller emblems keep the overview readable.
    this.flamePixels = 15 + 30 * Math.min(1, Math.max(0, (zoom - 10.5) / 6.5));
    this.emblems.own.uPixels.value = this.flamePixels;
    this.campfires.own.uMinPixels.value = this.flamePixels * 1.05;
    this.fireGlow.own.uPixels.value = this.flamePixels * 3;
    this.fireGlow.own.uAlpha.value = Math.min(1, Math.max(0, (zoom - 11.5) / 2));
  }

  /** Finds the marker under a finger, nearest first. */
  pick(sx: number, sy: number, rig: CameraRig, groundY: (x: number, z: number) => number): TapTarget | null {
    let best: TapTarget | null = null;
    let bestDistance = TAP_RADIUS_PX;
    const test = (spot: ScenePoint, height: number, target: () => TapTarget): void => {
      const p = rig.toScreen(spot.x, groundY(spot.x, spot.z), spot.z);
      if (!p) return;
      // Markers stand on their point, so the finger aims at the middle of them.
      const distance = Math.hypot(p.x - sx, p.y - height / 2 - sy);
      if (distance < bestDistance) {
        bestDistance = distance;
        best = target();
      }
    };
    for (const spot of this.shown) {
      const { source } = spot;
      const height = this.discovered.has(source.id) ? LANDMARK_PX : QUESTION_PX;
      test(spot, height, () => ({ id: source.id, kind: 'monument', location: source.location }));
    }
    for (const spot of this.firepits) {
      const { source } = spot;
      test(spot, spot.lit ? this.flamePixels : 0, () => ({ id: source.id, kind: 'firepit', location: source.location }));
    }
    return best;
  }
}
