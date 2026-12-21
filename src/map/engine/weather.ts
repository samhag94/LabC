/**
 * Weather in the 3D space between the camera and the ground. Every particle
 * and cloud has a fixed place in the world and wraps around the camera, so
 * they move with real parallax when the user pans, zooms and tilts.
 */
import {
  AdditiveBlending,
  Color,
  DoubleSide,
  InstancedBufferAttribute,
  InstancedBufferGeometry,
  MathUtils,
  Mesh,
  NormalBlending,
  PlaneGeometry,
  ShaderMaterial,
  type Object3D,
} from 'three';
import type { WeatherEffects } from '../../utils/weatherEffects';
import { BillboardField } from './billboards';
import type { CameraRig } from './cameraRig';
import { hash } from './noise';
import { PropBuilder } from './props';
import { COMMON_GLSL, LIGHT_GLSL, uniforms } from './shared';
import { createBolt } from './sprites';

function seeds(count: number, seed: number): InstancedBufferAttribute {
  const values = new Float32Array(count * 4);
  for (let i = 0; i < values.length; i++) values[i] = hash(i, count, seed);
  return new InstancedBufferAttribute(values, 4);
}

/** Position of a seed in a box around the camera target that tiles the world. */
const WRAP_GLSL = /* glsl */ `
vec2 wrapAround(vec2 seed, vec2 drift, float box) {
  return uCamTarget + (fract(seed + (drift - uCamTarget) / box) - 0.5) * box;
}`;

const particleVertex = /* glsl */ `
${COMMON_GLSL}
${WRAP_GLSL}
attribute vec4 aSeed;
uniform float uStrength, uKind;
varying vec2 vUv;
varying float vAlpha;
void main() {
  float box = uCamDist * 1.7;
  float top = uCamDist * 0.75;
  float speed = uKind < 0.5 ? 1.1 + aSeed.z * 0.35 : uKind < 1.5 ? 0.075 + aSeed.z * 0.05 : -0.012;
  float fall = fract(aSeed.y * 7.0 + aSeed.z + uTime * speed);
  float y = (1.0 - fall) * top;
  vec2 p = wrapAround(aSeed.xy, uWind * uTime * uCamDist * (uKind < 0.5 ? 0.006 : 0.004), box);
  vec2 lean = uWind * uCamDist * 0.012;
  p += lean * fall;
  if (uKind > 0.5) {
    // Flakes and motes swirl on their way.
    float t = uTime * (0.5 + aSeed.z) + aSeed.w * 40.0;
    p += vec2(sin(t), cos(t * 0.83)) * uCamDist * 0.022;
    y += sin(t * 0.7) * uCamDist * 0.012;
  }
  float ground = groundAt(p);
  vec4 clip = projectionMatrix * viewMatrix * vec4(p.x, ground + y, p.y, 1.0);
  float edge = 1.0 - smoothstep(0.36, 0.5, distance(p, uCamTarget) / box);
  vAlpha = edge * step(aSeed.w, uStrength) * smoothstep(0.0, 0.06, fall) * smoothstep(1.0, 0.94, fall);
  if (uKind < 0.5) {
    // A streak between two points in space, so it always leans the right way.
    float len = uCamDist * (0.035 + aSeed.z * 0.03);
    vec4 tail = projectionMatrix * viewMatrix * vec4(p.x - lean.x * 0.25, ground + y + len, p.y - lean.y * 0.25, 1.0);
    vec4 at = mix(clip, tail, uv.y);
    vec2 dir = normalize((tail.xy / tail.w - clip.xy / clip.w) * uViewport + 0.0001);
    at.xy += vec2(-dir.y, dir.x) * position.x * 2.6 / uViewport * at.w;
    clip = at;
  } else {
    float size = uKind < 1.5 ? 5.5 + aSeed.z * 8.0 : 5.0 + aSeed.z * 9.0;
    clip.xy += position.xy * size * 2.0 / uViewport * clip.w;
    if (uKind > 1.5) vAlpha *= 0.45 + 0.45 * sin(uTime * (0.8 + aSeed.z) + aSeed.w * 30.0);
  }
  vUv = uv;
  gl_Position = clip;
}`;

const particleFragment = /* glsl */ `
${COMMON_GLSL}
uniform float uKind;
varying vec2 vUv;
varying float vAlpha;
void main() {
  if (vAlpha < 0.01) discard;
  if (uKind < 0.5) {
    gl_FragColor = vec4(vec3(0.80, 0.90, 1.0) + uFlash * 0.2, vAlpha * 0.62 * (1.0 - vUv.y * 0.75));
    return;
  }
  float soft = 1.0 - smoothstep(0.12, 0.5, length(vUv - 0.5));
  vec3 color = uKind < 1.5 ? vec3(1.0) : vec3(1.0, 0.86, 0.45);
  gl_FragColor = vec4(color, soft * vAlpha * (uKind < 1.5 ? 0.95 : 0.8));
}`;

function createParticles(kind: 0 | 1 | 2, count: number): { mesh: Mesh; strength: { value: number } } {
  const plane = new PlaneGeometry(1, 1);
  const geometry = new InstancedBufferGeometry();
  geometry.setAttribute('position', plane.getAttribute('position'));
  geometry.setAttribute('uv', plane.getAttribute('uv'));
  geometry.setIndex(plane.index);
  geometry.setAttribute('aSeed', seeds(count, kind));
  geometry.instanceCount = count;
  const strength = { value: 0 };
  const mesh = new Mesh(
    geometry,
    new ShaderMaterial({
      uniforms: { ...uniforms, uStrength: strength, uKind: { value: kind } },
      vertexShader: particleVertex,
      fragmentShader: particleFragment,
      transparent: true,
      depthWrite: false,
      side: DoubleSide,
      blending: kind === 2 ? AdditiveBlending : NormalBlending,
    }),
  );
  mesh.frustumCulled = false;
  mesh.renderOrder = 21;
  return { mesh, strength };
}

const CLOUDS = 64;

const cloudVertex = /* glsl */ `
${COMMON_GLSL}
${WRAP_GLSL}
attribute vec4 aSeed;
uniform float uClouds;
varying vec3 vNormal2, vWorld;
varying float vAlpha;
void main() {
  float box = uCamDist * 3.0;
  vec2 p = wrapAround(aSeed.xy, uWind * uTime * uCamDist * 0.0035, box);
  float here = smoothstep(0.0, 0.12, uClouds - aSeed.w);
  float size = uCamDist * (0.09 + 0.10 * aSeed.z) * here;
  float turn = aSeed.z * 6.28;
  mat2 r = mat2(cos(turn), -sin(turn), sin(turn), cos(turn));
  vec3 q = position;
  q.xz = r * q.xz;
  vNormal2 = normal;
  vNormal2.xz = r * vNormal2.xz;
  vec3 center = vec3(p.x, uCamDist * (0.24 + 0.12 * aSeed.z), p.y);
  // Clouds frame the view and shrink away in the middle, so the map stays readable.
  vec4 clip = projectionMatrix * viewMatrix * vec4(center, 1.0);
  size *= smoothstep(0.46, 0.74, length(clip.xy / clip.w * vec2(0.8, 1.0)));
  vWorld = center + q * size;
  vAlpha = 0.95 * smoothstep(0.48, 0.6, distance(cameraPosition, center) / uCamDist);
  vAlpha *= 1.0 - smoothstep(0.42, 0.5, distance(p, uCamTarget) / box);
  gl_Position = projectionMatrix * viewMatrix * vec4(vWorld, 1.0);
}`;

const cloudFragment = /* glsl */ `
${COMMON_GLSL}
${LIGHT_GLSL}
uniform float uDarkness;
varying vec3 vNormal2, vWorld;
varying float vAlpha;
void main() {
  if (vAlpha < 0.02) discard;
  vec3 n = normalize(vNormal2);
  vec3 base = mix(vec3(1.0), vec3(0.36, 0.39, 0.47), uDarkness);
  float light = 0.80 + 0.20 * n.y + 0.14 * dot(n, uSunDir);
  vec3 color = base * light + vec3(0.7, 0.75, 1.0) * uFlash * 0.7;
  gl_FragColor = vec4(applyHaze(color, vWorld), vAlpha);
}`;

function createClouds(): { mesh: Mesh; clouds: { value: number }; darkness: { value: number } } {
  const shape = new PropBuilder();
  const puffs = [
    [0, 0, 0, 0.42], [0.42, -0.04, 0.08, 0.3], [-0.44, -0.05, -0.04, 0.31],
    [0.16, 0.12, -0.26, 0.28], [-0.18, 0.05, 0.28, 0.26], [0.74, -0.1, 0, 0.18],
  ] as const;
  for (const [x, y, z, radius] of puffs) shape.ball(radius, { at: [x, y, z], scale: [1, 0.62, 1], color: 0xffffff });
  const base = shape.build();
  const geometry = new InstancedBufferGeometry();
  geometry.setAttribute('position', base.getAttribute('position'));
  geometry.setAttribute('normal', base.getAttribute('normal'));
  geometry.setAttribute('aSeed', seeds(CLOUDS, 5));
  geometry.instanceCount = CLOUDS;
  const clouds = { value: 0 };
  const darkness = { value: 0 };
  const mesh = new Mesh(
    geometry,
    new ShaderMaterial({
      uniforms: { ...uniforms, uClouds: clouds, uDarkness: darkness },
      vertexShader: cloudVertex,
      fragmentShader: cloudFragment,
      transparent: true,
    }),
  );
  mesh.frustumCulled = false;
  mesh.renderOrder = 20;
  return { mesh, clouds, darkness };
}

const mistVertex = /* glsl */ `
${COMMON_GLSL}
uniform float uLevel;
varying vec3 vWorld;
void main() {
  vec2 p = uCamTarget + position.xy * uCamDist * 7.0;
  vWorld = vec3(p.x, uCamDist * uLevel, p.y);
  gl_Position = projectionMatrix * viewMatrix * vec4(vWorld, 1.0);
}`;

const mistFragment = /* glsl */ `
${COMMON_GLSL}
uniform float uLevel;
varying vec3 vWorld;
void main() {
  vec2 p = vWorld.xz / (uCamDist * 2.2);
  vec2 drift = uWind * uTime * 0.0035 * (1.0 + uLevel * 5.0) + uLevel * 7.3;
  float n = texture2D(uNoise, p + drift).r * 0.6 + texture2D(uNoise, p * 2.1 - drift * 0.6).g * 0.4;
  float a = smoothstep(0.36, 0.70, n) * uFog * 0.5;
  a *= 1.0 - smoothstep(2.4, 3.5, distance(vWorld.xz, uCamTarget) / uCamDist);
  gl_FragColor = vec4(uHazeColor * 1.03 + uFlash * 0.3, a);
}`;

/** Numbers that are blended when the weather changes. */
type Level = 'rain' | 'snow' | 'frost' | 'clouds' | 'cloudDarkness' | 'fog' | 'motes' | 'sun' | 'ambient' | 'wind';

export class Weather {
  private readonly rain = createParticles(0, 1500);
  private readonly snow = createParticles(1, 1300);
  private readonly motes = createParticles(2, 130);
  private readonly sky = createClouds();
  private readonly mist: Mesh[];
  private readonly bolt = new BillboardField({ texture: createBolt(), pixels: 300, capacity: 1, additive: true, renderOrder: 22 });
  private target: WeatherEffects | null = null;
  private readonly now: Record<Level, number> = {
    rain: 0, snow: 0, frost: 0, clouds: 0, cloudDarkness: 0, fog: 0, motes: 0, sun: 1, ambient: 0.6, wind: 2,
  };
  private readonly sunColor = new Color(1, 0.95, 0.85);
  private readonly ambientColor = new Color(0.9, 0.95, 1);
  private flash = 0;
  private nextFlash = 2;
  private echo = false;

  constructor(parent: Object3D) {
    this.mist = [0.05, 0.13, 0.24].map((level) => {
      const mesh = new Mesh(
        new PlaneGeometry(1, 1),
        new ShaderMaterial({
          uniforms: { ...uniforms, uLevel: { value: level } },
          vertexShader: mistVertex,
          fragmentShader: mistFragment,
          transparent: true,
          depthWrite: false,
          side: DoubleSide,
        }),
      );
      mesh.frustumCulled = false;
      mesh.renderOrder = 18 + level;
      return mesh;
    });
    parent.add(this.rain.mesh, this.snow.mesh, this.motes.mesh, this.sky.mesh, this.bolt.mesh, ...this.mist);
  }

  set(effects: WeatherEffects): void {
    const isFirst = this.target === null;
    this.target = effects;
    if (isFirst) this.blend(1);
  }

  private blend(t: number): void {
    const { target, now } = this;
    if (!target) return;
    for (const key of Object.keys(now) as Level[]) now[key] = MathUtils.lerp(now[key], target[key], t);
    this.sunColor.lerp(new Color(...target.sunColor), t);
    this.ambientColor.lerp(new Color(...target.ambientColor), t);
  }

  update(dt: number, rig: CameraRig): void {
    if (!this.target) return;
    this.blend(1 - Math.exp(-dt * 1.8));
    const { now } = this;

    this.rain.strength.value = now.rain;
    this.snow.strength.value = now.snow;
    this.motes.strength.value = now.motes;
    this.rain.mesh.visible = now.rain > 0.02;
    this.snow.mesh.visible = now.snow > 0.02;
    this.motes.mesh.visible = now.motes > 0.02;
    this.sky.clouds.value = now.clouds;
    this.sky.darkness.value = now.cloudDarkness;
    this.sky.mesh.visible = now.clouds > 0.02;
    this.mist.forEach((mesh) => (mesh.visible = now.fog > 0.03));

    uniforms.uRain.value = now.rain;
    uniforms.uFrost.value = now.frost;
    uniforms.uFog.value = now.fog;
    uniforms.uCloudShadow.value = Math.min(0.75, now.clouds * 0.7);
    uniforms.uWind.value.set(now.wind, now.wind * 0.35);
    uniforms.uSunColor.value.copy(this.sunColor).multiplyScalar(now.sun);
    uniforms.uAmbient.value.copy(this.ambientColor).multiplyScalar(now.ambient);
    uniforms.uHazeColor.value
      .copy(this.ambientColor)
      .lerp(new Color(1, 0.95, 0.84), 0.45 * now.sun)
      .multiplyScalar(0.98 - now.cloudDarkness * 0.42);
    this.updateLightning(dt, rig);
  }

  /** A soft double flash every few seconds, never fast enough to strobe. */
  private updateLightning(dt: number, rig: CameraRig): void {
    this.flash *= Math.exp(-dt * 4.5);
    if (this.target?.lightning) {
      this.nextFlash -= dt;
      if (this.nextFlash <= 0) {
        this.flash = this.echo ? 0.45 : 0.75;
        this.nextFlash = this.echo ? 5 + Math.random() * 5 : 0.4;
        if (!this.echo) {
          const angle = Math.random() * Math.PI * 2;
          const distance = rig.distance * (0.2 + Math.random() * 0.4);
          this.bolt.clear();
          this.bolt.push(rig.view.x + Math.cos(angle) * distance, rig.view.z + Math.sin(angle) * distance);
          this.bolt.commit();
        }
        this.echo = !this.echo;
      }
    }
    if (this.flash < 0.01) this.flash = 0;
    uniforms.uFlash.value = this.flash;
    this.bolt.own.uAlpha.value = Math.min(1, this.flash * 1.6);
    this.bolt.mesh.visible = this.flash > 0.05;
  }
}
