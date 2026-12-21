/** The explorer on the map: a figurine with lantern, light ring and direction arrow. */
import type { Object3D, ShaderMaterial } from 'three';
import type { PlayerState } from '../../types/mapBridge';
import { sceneDistance, toScene, type ScenePoint } from '../../utils/mapProjection';
import { createDecal } from './billboards';
import { createExplorer } from './models';
import { PropField } from './props';

/** Longer moves are jumps (demo mode, a new GPS fix), not walking. */
const JUMP_M = 400;
/** Sizes on screen in CSS pixels when zoomed in. */
const FIGURE_PX = 62;
const RING_PX = 120;

const RING = /* glsl */ `
  vec2 q = vUv - 0.5;
  float r = length(q) * 2.0;
  float pulse = fract(uTime * 0.45);
  float ring = smoothstep(0.05, 0.0, abs(r - 0.42)) * 0.9;
  ring += smoothstep(0.06, 0.0, abs(r - (0.42 + pulse * 0.5))) * (1.0 - pulse) * 0.7;
  float disc = (1.0 - smoothstep(0.0, 0.42, r)) * 0.55;
  float shadow = (1.0 - smoothstep(0.05, 0.24, r)) * 0.35;
  float y = q.y * 2.0;
  float arrow = uHasHeading * step(0.5, y) * step(abs(q.x) * 2.0, (0.80 - y) * 0.62);
  float a = clamp(ring + disc + arrow, 0.0, 1.0) * (1.0 - smoothstep(0.92, 1.0, r));
  vec3 tone = mix(vec3(1.0, 0.78, 0.25), vec3(1.0, 0.95, 0.72), arrow);
  color = vec4(tone * a * (1.0 - shadow), max(a, shadow));`;

export class Player {
  readonly position: ScenePoint = { x: 0, z: 0 };
  private target: ScenePoint | null = null;
  private heading = 0;
  private targetHeading = 0;
  private time = 0;
  private readonly figure = new PropField(createExplorer(), { capacity: 1, minPixels: FIGURE_PX, snowCap: 0.3, bias: 0.06, renderOrder: 4 });
  private readonly ring = createDecal({ fragment: RING, pixels: RING_PX, flat: true, renderOrder: 2 });
  private readonly hasHeading = { value: 0 };

  constructor(parent: Object3D) {
    const material = this.ring.mesh.material as ShaderMaterial;
    material.uniforms.uHasHeading = this.hasHeading;
    material.fragmentShader = `uniform float uHasHeading;\n${material.fragmentShader}`;
    this.ring.mesh.visible = false;
    parent.add(this.figure.mesh, this.ring.mesh);
  }

  set(player: PlayerState | null): void {
    if (!player) {
      this.target = null;
      this.figure.clear();
      this.figure.commit();
      this.ring.mesh.visible = false;
      return;
    }
    const next = toScene(player);
    if (!this.target || sceneDistance(this.position, next) > JUMP_M) Object.assign(this.position, next);
    this.target = next;
    this.hasHeading.value = player.heading === null ? 0 : 1;
    if (player.heading !== null) this.targetHeading = (player.heading * Math.PI) / 180;
    this.ring.mesh.visible = true;
  }

  update(dt: number, zoom: number): void {
    if (!this.target) return;
    // Smaller in the overview, where the explored land would be hidden otherwise.
    const scale = 0.55 + 0.45 * Math.min(1, Math.max(0, (zoom - 10.5) / 3));
    this.figure.own.uMinPixels.value = FIGURE_PX * scale;
    this.ring.own.uPixels.value = RING_PX * scale;
    this.time += dt;
    const ease = 1 - Math.exp(-dt * 5);
    this.position.x += (this.target.x - this.position.x) * ease;
    this.position.z += (this.target.z - this.position.z) * ease;
    const turn = Math.atan2(
      Math.sin(this.targetHeading - this.heading),
      Math.cos(this.targetHeading - this.heading),
    );
    this.heading += turn * ease;
    this.figure.clear();
    // The model carries its backpack to the south, so heading 0 faces north.
    this.figure.push(this.position.x, this.position.z, 8, -this.heading);
    this.figure.commit();
    this.figure.own.uLift.value = 0.05 + Math.abs(Math.sin(this.time * 2.6)) * 0.07;
    this.ring.own.uCenter.value.x = this.position.x;
    this.ring.own.uCenter.value.y = this.position.z;
    this.ring.own.uTurn.value = this.heading;
  }
}
