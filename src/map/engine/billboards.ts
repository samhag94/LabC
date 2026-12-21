/** Flat pictures: billboards that face the camera and decals that lie on the ground. */
import {
  AdditiveBlending,
  CustomBlending,
  DoubleSide,
  DynamicDrawUsage,
  InstancedBufferAttribute,
  InstancedBufferGeometry,
  Mesh,
  OneFactor,
  OneMinusSrcAlphaFactor,
  PlaneGeometry,
  ShaderMaterial,
  Vector3,
  type Texture,
} from 'three';
import { COMMON_GLSL, LIGHT_GLSL, uniforms } from './shared';

const billboardVertex = /* glsl */ `
${COMMON_GLSL}
attribute vec4 aInstance; // x, z, scale, lift in own heights
uniform float uPixels, uGrow, uPulse;
varying vec2 vUv;
varying float vPhase;
void main() {
  vec2 c = aInstance.xy;
  vPhase = c.x * 0.13 + c.y * 0.07;
  float pulse = 1.0 + uPulse * 0.14 * sin(uTime * 4.0 + vPhase);
  vec4 clip = projectionMatrix * viewMatrix * vec4(c.x, groundAt(c), c.y, 1.0);
  vec2 offset = vec2(position.x, position.y + 0.5 + aInstance.w);
  offset.y += uPulse * 0.05 * sin(uTime * 2.2 + vPhase);
  clip.xy += offset * uPixels * aInstance.z * uGrow * pulse * 2.0 / uViewport * clip.w;
  // Nearer than the ground it stands on, so that hills do not cut it off.
  clip.z -= 0.02 * clip.w;
  vUv = uv;
  gl_Position = clip;
}`;

const billboardFragment = /* glsl */ `
${COMMON_GLSL}
uniform sampler2D uTexture;
uniform vec3 uTint;
uniform float uAlpha, uFlicker;
varying vec2 vUv;
varying float vPhase;
void main() {
  vec4 t = texture2D(uTexture, vUv);
  float flicker = 1.0 - uFlicker * (0.18 + 0.18 * sin(uTime * 11.0 + vPhase * 9.0) * sin(uTime * 7.3 + vPhase));
  gl_FragColor = vec4(t.rgb * uTint, t.a) * uAlpha * flicker;
  if (gl_FragColor.a < 0.004) discard;
}`;

export interface BillboardOptions {
  texture: Texture;
  /** Height on screen in CSS pixels. */
  pixels: number;
  capacity: number;
  additive?: boolean;
  tint?: [number, number, number];
  pulse?: number;
  flicker?: number;
  depthTest?: boolean;
  renderOrder: number;
}

export class BillboardField {
  readonly mesh: Mesh<InstancedBufferGeometry, ShaderMaterial>;
  readonly own;
  private readonly instances: InstancedBufferAttribute;
  private count = 0;

  constructor(options: BillboardOptions) {
    const plane = new PlaneGeometry(1, 1);
    const geometry = new InstancedBufferGeometry();
    geometry.setAttribute('position', plane.getAttribute('position'));
    geometry.setAttribute('uv', plane.getAttribute('uv'));
    geometry.setIndex(plane.index);
    this.instances = new InstancedBufferAttribute(new Float32Array(options.capacity * 4), 4);
    this.instances.setUsage(DynamicDrawUsage);
    geometry.setAttribute('aInstance', this.instances);
    geometry.instanceCount = 0;
    this.own = {
      uTexture: { value: options.texture },
      uPixels: { value: options.pixels },
      uGrow: { value: 1 },
      uAlpha: { value: 1 },
      uPulse: { value: options.pulse ?? 0 },
      uFlicker: { value: options.flicker ?? 0 },
      uTint: { value: new Vector3(...(options.tint ?? [1, 1, 1])) },
    };
    this.mesh = new Mesh(
      geometry,
      new ShaderMaterial({
        uniforms: { ...uniforms, ...this.own },
        vertexShader: billboardVertex,
        fragmentShader: billboardFragment,
        transparent: true,
        depthWrite: false,
        depthTest: options.depthTest ?? false,
        // Canvas textures have premultiplied alpha.
        ...(options.additive
          ? { blending: AdditiveBlending, premultipliedAlpha: true }
          : { blending: CustomBlending, blendSrc: OneFactor, blendDst: OneMinusSrcAlphaFactor }),
      }),
    );
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = options.renderOrder;
    this.mesh.visible = false;
  }

  clear(): void {
    this.count = 0;
  }

  push(x: number, z: number, scale = 1, lift = 0): void {
    if (this.count >= this.instances.count) return;
    this.instances.setXYZW(this.count++, x, z, scale, lift);
  }

  commit(): void {
    this.mesh.geometry.instanceCount = this.count;
    this.mesh.visible = this.count > 0;
    this.instances.needsUpdate = true;
  }
}

const decalVertex = /* glsl */ `
${COMMON_GLSL}
uniform vec2 uCenter;
uniform float uSize, uPixels, uTurn, uFlat;
varying vec2 vUv;
varying vec3 vWorld;
void main() {
  vec4 view = viewMatrix * vec4(uCenter.x, groundAt(uCenter), uCenter.y, 1.0);
  float size = max(uSize, uPixels * -view.z * uPixel);
  float s = sin(uTurn), c = cos(uTurn);
  vec2 q = position.xy * size;
  vec2 p = uCenter + vec2(q.x * c + q.y * s, q.x * s - q.y * c);
  vWorld = vec3(p.x, groundAt(mix(p, uCenter, uFlat)), p.y);
  vUv = uv;
  gl_Position = projectionMatrix * viewMatrix * vec4(vWorld, 1.0);
  gl_Position.z -= mix(0.014, 0.045, uFlat) * gl_Position.w;
}`;

/** A picture lying on the ground, north up when `turn` is 0. */
export function createDecal(options: {
  /** GLSL body that sets `color` (premultiplied) from `vUv` and `mask`. */
  fragment: string;
  texture?: Texture;
  /** Width in metres. */
  size?: number;
  /** Smallest width in CSS pixels. */
  pixels?: number;
  /** Stays level instead of following the terrain. */
  flat?: boolean;
  renderOrder: number;
}): { mesh: Mesh; own: { uCenter: { value: { x: number; y: number } }; uTurn: { value: number }; uPixels: { value: number } } } {
  const own = {
    uCenter: { value: { x: 0, y: 0 } },
    uTurn: { value: 0 },
    uFlat: { value: options.flat ? 1 : 0 },
    uSize: { value: options.size ?? 0 },
    uPixels: { value: options.pixels ?? 0 },
    uTexture: { value: options.texture ?? null },
  };
  const segments = 12;
  const plane = new PlaneGeometry(1, 1, segments, segments);
  const mesh = new Mesh(
    plane,
    new ShaderMaterial({
      uniforms: { ...uniforms, ...own },
      vertexShader: decalVertex,
      fragmentShader: /* glsl */ `
        ${COMMON_GLSL}
        ${LIGHT_GLSL}
        uniform sampler2D uTexture;
        varying vec2 vUv;
        varying vec3 vWorld;
        void main() {
          vec4 color = vec4(0.0);
          float mask = revealMask(vWorld.xz);
          ${options.fragment}
          if (color.a < 0.004) discard;
          gl_FragColor = color;
        }`,
      transparent: true,
      depthWrite: false,
      side: DoubleSide,
      blending: CustomBlending,
      blendSrc: OneFactor,
      blendDst: OneMinusSrcAlphaFactor,
    }),
  );
  mesh.frustumCulled = false;
  mesh.renderOrder = options.renderOrder;
  return { mesh, own };
}
