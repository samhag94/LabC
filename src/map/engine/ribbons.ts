/**
 * Trails and the municipality border as ribbons that hug the ground. On paper
 * they are dashed ink; on revealed land the trails become sandy paths.
 */
import { BufferAttribute, BufferGeometry, DoubleSide, Mesh, ShaderMaterial } from 'three';
import type { MapWorld } from '../../types/mapBridge';
import { positionToScene, type ScenePoint } from '../../utils/mapProjection';
import { COMMON_GLSL, LIGHT_GLSL, uniforms } from './shared';

/** Long stretches are split so that they can follow the hills. */
const MAX_STEP_M = 45;

const vertexShader = /* glsl */ `
${COMMON_GLSL}
attribute vec4 aLine; // normal xz, side, distance along the line
attribute float aStyle;
varying vec3 vWorld;
varying float vSide, vAlong, vStyle, vMask;
/** Paths along a shore stay level instead of dipping into the lake. */
float pathAt(vec2 p) {
  return revealMask(p) * uExag * (PLATEAU + max(texture2D(uHeight, landUv(p)).r, -1.0));
}
void main() {
  vec2 p = position.xz;
  vec4 view = viewMatrix * vec4(p.x, pathAt(p), p.y, 1.0);
  float metersPerPixel = -view.z * uPixel;
  vMask = revealMask(p);
  float pixels = mix(mix(1.7, mix(3.0, 1.6, smoothstep(2500.0, 9000.0, uCamDist)), vMask), 1.5, aStyle);
  float halfWidth = max(mix(1.3, 0.5, aStyle), pixels * metersPerPixel);
  p += aLine.xy * aLine.z * halfWidth;
  vWorld = vec3(p.x, pathAt(p), p.y);
  vSide = aLine.z;
  vAlong = aLine.w;
  vStyle = aStyle;
  gl_Position = projectionMatrix * viewMatrix * vec4(vWorld, 1.0);
  // Pulled towards the camera, so that the coarser terrain grid cannot cover it.
  gl_Position.z -= 0.012 * gl_Position.w;
}`;

const fragmentShader = /* glsl */ `
${COMMON_GLSL}
${LIGHT_GLSL}
varying vec3 vWorld;
varying float vSide, vAlong, vStyle, vMask;
void main() {
  // Dashes keep about the same length on screen at every zoom level.
  float period = exp2(floor(log2(uCamDist * 0.034)));
  float t = fract(vAlong / period);
  float side = abs(vSide);
  vec3 color;
  float alpha;
  if (vStyle > 0.5) {
    float dash = max(step(t, 0.55), step(0.70, t) * step(t, 0.82));
    color = vec3(0.62, 0.17, 0.10);
    alpha = dash * 0.8 * (1.0 - smoothstep(0.6, 1.0, side));
  } else {
    float dash = smoothstep(0.0, 0.08, t) * (1.0 - smoothstep(0.62, 0.70, t));
    vec3 ink = vec3(0.30, 0.13, 0.05);
    vec3 path = mix(vec3(1.0, 0.90, 0.66), vec3(0.66, 0.45, 0.24), smoothstep(0.55, 0.85, side));
    path = shadeLit(path, vec3(0.0, 1.0, 0.0), 1.0);
    color = mix(ink, path, step(0.5, vMask));
    alpha = mix(dash * 0.92, 1.0, step(0.5, vMask)) * (1.0 - smoothstep(0.82, 1.0, side));
  }
  if (alpha < 0.02) discard;
  gl_FragColor = vec4(applyHaze(color, vWorld), alpha);
}`;

function subdivide(line: ScenePoint[]): ScenePoint[] {
  const result: ScenePoint[] = [];
  line.forEach((point, i) => {
    const previous = line[i - 1];
    if (previous) {
      const length = Math.hypot(point.x - previous.x, point.z - previous.z);
      if (length < 0.5) return;
      const steps = Math.ceil(length / MAX_STEP_M);
      for (let s = 1; s < steps; s++) {
        const t = s / steps;
        result.push({
          x: previous.x + (point.x - previous.x) * t,
          z: previous.z + (point.z - previous.z) * t,
        });
      }
    }
    result.push(point);
  });
  return result;
}

export function createRibbons(world: MapWorld): Mesh {
  const positions: number[] = [];
  const lines: number[] = [];
  const styles: number[] = [];
  const indices: number[] = [];

  const add = (points: ScenePoint[], style: number): void => {
    const path = subdivide(points);
    if (path.length < 2) return;
    let along = 0;
    path.forEach((point, i) => {
      const a = path[Math.max(0, i - 1)]!;
      const b = path[Math.min(path.length - 1, i + 1)]!;
      const length = Math.hypot(b.x - a.x, b.z - a.z) || 1;
      if (i > 0) along += Math.hypot(point.x - a.x, point.z - a.z);
      const base = positions.length / 3;
      for (const side of [-1, 1]) {
        positions.push(point.x, 0, point.z);
        lines.push(-(b.z - a.z) / length, (b.x - a.x) / length, side, along);
        styles.push(style);
      }
      if (i > 0) indices.push(base - 2, base - 1, base, base, base - 1, base + 1);
    });
  };

  world.boundary.forEach((rings) => rings.forEach((ring) => add(ring.map(positionToScene), 1)));
  world.trails.forEach((trail) => trail.lines.forEach((line) => add(line.map(positionToScene), 0)));

  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(new Float32Array(positions), 3));
  geometry.setAttribute('aLine', new BufferAttribute(new Float32Array(lines), 4));
  geometry.setAttribute('aStyle', new BufferAttribute(new Float32Array(styles), 1));
  geometry.setIndex(new BufferAttribute(new Uint32Array(indices), 1));
  const mesh = new Mesh(
    geometry,
    new ShaderMaterial({ uniforms, vertexShader, fragmentShader, transparent: true, depthWrite: false, side: DoubleSide }),
  );
  mesh.frustumCulled = false;
  mesh.renderOrder = 1;
  return mesh;
}
