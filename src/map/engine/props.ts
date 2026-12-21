/**
 * Low-poly 3D objects. Every kind of object is one instanced mesh whose shader
 * places the instances on the ground, so hundreds of them cost one draw call.
 */
import {
  BoxGeometry,
  BufferAttribute,
  BufferGeometry,
  Color,
  ConeGeometry,
  CylinderGeometry,
  DodecahedronGeometry,
  DynamicDrawUsage,
  Euler,
  IcosahedronGeometry,
  InstancedBufferAttribute,
  InstancedBufferGeometry,
  Matrix4,
  Mesh,
  Quaternion,
  ShaderMaterial,
  Vector3,
} from 'three';
import { COMMON_GLSL, LIGHT_GLSL, uniforms } from './shared';

type Triple = [number, number, number];

interface PartOptions {
  at?: Triple;
  rotate?: Triple;
  scale?: Triple | number;
  color: number;
  /** 0 = lit by the sun, 1 = shines by itself. Flames also flicker. */
  glow?: number;
}

/** Collects coloured primitives into one geometry. Objects are 1 unit tall. */
export class PropBuilder {
  private readonly positions: number[] = [];
  private readonly normals: number[] = [];
  private readonly colors: number[] = [];
  private readonly glows: number[] = [];

  add(source: BufferGeometry, { at = [0, 0, 0], rotate = [0, 0, 0], scale = 1, color, glow = 0 }: PartOptions): this {
    const geometry = source.index ? source.toNonIndexed() : source;
    const size = typeof scale === 'number' ? new Vector3(scale, scale, scale) : new Vector3(...scale);
    geometry.applyMatrix4(
      new Matrix4().compose(new Vector3(...at), new Quaternion().setFromEuler(new Euler(...rotate)), size),
    );
    geometry.computeVertexNormals();
    // Kept as sRGB values, because the shaders work directly in screen colours.
    const { r, g, b } = new Color().setHex(color, 'srgb-linear');
    const count = geometry.getAttribute('position').count;
    this.positions.push(...geometry.getAttribute('position').array);
    this.normals.push(...geometry.getAttribute('normal').array);
    for (let i = 0; i < count; i++) {
      this.colors.push(r, g, b);
      this.glows.push(glow);
    }
    return this;
  }

  /** Without a bottom, which is never seen on things standing on the ground. */
  cone(radius: number, height: number, sides: number, options: PartOptions): this {
    return this.add(new ConeGeometry(radius, height, sides, 1, true), options);
  }
  cylinder(top: number, bottom: number, height: number, sides: number, options: PartOptions): this {
    return this.add(new CylinderGeometry(top, bottom, height, sides), options);
  }
  /** Open tube, the cheapest tree trunk. */
  trunk(radius: number, height: number, options: PartOptions): this {
    return this.add(new CylinderGeometry(radius * 0.8, radius, height, 4, 1, true), options);
  }
  box(width: number, height: number, depth: number, options: PartOptions): this {
    return this.add(new BoxGeometry(width, height, depth), options);
  }
  ball(radius: number, options: PartOptions): this {
    return this.add(new IcosahedronGeometry(radius, 0), options);
  }
  rock(radius: number, options: PartOptions): this {
    return this.add(new DodecahedronGeometry(radius, 0), options);
  }

  build(): BufferGeometry {
    const geometry = new BufferGeometry();
    geometry.setAttribute('position', new BufferAttribute(new Float32Array(this.positions), 3));
    geometry.setAttribute('normal', new BufferAttribute(new Float32Array(this.normals), 3));
    geometry.setAttribute('color', new BufferAttribute(new Float32Array(this.colors), 3));
    geometry.setAttribute('aGlow', new BufferAttribute(new Float32Array(this.glows), 1));
    return geometry;
  }
}

const vertexShader = /* glsl */ `
${COMMON_GLSL}
attribute vec3 color;
attribute float aGlow;
attribute vec4 aInstance; // x, z, height in metres, rotation
attribute float aShade;
uniform float uMinPixels, uGrow, uLift, uSway, uRise, uFadeRadius, uBias;
varying vec3 vColor, vNormal2, vWorld;
varying float vGlow;
void main() {
  vec2 c = aInstance.xy;
  float ground = groundAt(c);
  vec4 view = viewMatrix * vec4(c.x, ground, c.y, 1.0);
  float size = max(aInstance.z, uMinPixels * -view.z * uPixel) * uGrow;
  // Trees and rocks grow out of the ground as the land is revealed.
  size *= mix(1.0, smoothstep(0.45, 0.95, revealMask(c)), uRise);
  size *= 1.0 - smoothstep(uFadeRadius * 0.8, uFadeRadius, distance(c, uCamTarget));

  vec3 p = position;
  float phase = c.x * 0.37 + c.y * 0.61;
  if (aGlow > 0.5) {
    float flicker = sin(uTime * 9.0 + phase + p.y * 9.0) * 0.5 + sin(uTime * 14.0 + phase * 2.0) * 0.5;
    p.y *= 1.0 + flicker * 0.09 * step(0.75, aGlow);
    p.x += flicker * 0.05 * p.y * step(0.75, aGlow);
  }
  float gust = sin(uTime * (0.9 + length(uWind) * 0.12) + phase) * uSway * (0.012 + length(uWind) * 0.004);
  p.x += gust * p.y * p.y;

  float s = sin(aInstance.w), k = cos(aInstance.w);
  mat3 turn = mat3(k, 0.0, -s, 0.0, 1.0, 0.0, s, 0.0, k);
  vWorld = vec3(c.x, ground, c.y) + turn * p * size + vec3(0.0, uLift * size, 0.0);
  vNormal2 = turn * normal;
  vColor = color * aShade;
  vGlow = aGlow;
  gl_Position = projectionMatrix * viewMatrix * vec4(vWorld, 1.0);
  gl_Position.z -= uBias * gl_Position.w;
}`;

const fragmentShader = /* glsl */ `
${COMMON_GLSL}
${LIGHT_GLSL}
uniform float uSnowCap;
varying vec3 vColor, vNormal2, vWorld;
varying float vGlow;
void main() {
  vec3 n = normalize(vNormal2);
  vec3 albedo = mix(vColor, vec3(0.95, 0.97, 1.0), uFrost * uSnowCap * smoothstep(0.1, 0.6, n.y) * 0.85);
  vec3 lit = shadeLit(albedo, n, cloudShade(vWorld.xz));
  gl_FragColor = vec4(applyHaze(mix(lit, vColor * 1.08, vGlow), vWorld), 1.0);
}`;

export interface PropOptions {
  capacity: number;
  /** Smallest height on screen in CSS pixels. */
  minPixels?: number;
  /** 1 = only stands on revealed land, 0 = also on parchment. */
  rise?: 0 | 1;
  sway?: number;
  snowCap?: number;
  /** Pulls important objects in front of the trees around them. */
  bias?: number;
  renderOrder?: number;
}

/** One kind of object, drawn at many places. */
export class PropField {
  readonly mesh: Mesh<InstancedBufferGeometry, ShaderMaterial>;
  readonly own: Record<'uMinPixels' | 'uGrow' | 'uLift' | 'uSway' | 'uRise' | 'uFadeRadius' | 'uSnowCap' | 'uBias', { value: number }>;
  private readonly instances: InstancedBufferAttribute;
  private readonly shades: InstancedBufferAttribute;
  private readonly capacity: number;
  private count = 0;

  constructor(base: BufferGeometry, options: PropOptions) {
    const { capacity, minPixels = 0, rise = 0, sway = 0, snowCap = 1, bias = 0, renderOrder = 2 } = options;
    this.capacity = capacity;
    const geometry = new InstancedBufferGeometry();
    for (const [name, attribute] of Object.entries(base.attributes)) geometry.setAttribute(name, attribute);
    this.instances = new InstancedBufferAttribute(new Float32Array(capacity * 4), 4);
    this.shades = new InstancedBufferAttribute(new Float32Array(capacity), 1);
    this.instances.setUsage(DynamicDrawUsage);
    this.shades.setUsage(DynamicDrawUsage);
    geometry.setAttribute('aInstance', this.instances);
    geometry.setAttribute('aShade', this.shades);
    geometry.instanceCount = 0;
    this.own = {
      uMinPixels: { value: minPixels },
      uGrow: { value: 1 },
      uLift: { value: 0 },
      uSway: { value: sway },
      uRise: { value: rise },
      uFadeRadius: { value: 1e9 },
      uSnowCap: { value: snowCap },
      uBias: { value: bias },
    };
    this.mesh = new Mesh(
      geometry,
      new ShaderMaterial({ uniforms: { ...uniforms, ...this.own }, vertexShader, fragmentShader }),
    );
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = renderOrder;
    this.mesh.visible = false;
  }

  clear(): void {
    this.count = 0;
  }

  /** Returns false when the field is full. */
  push(x: number, z: number, size: number, rotation = 0, shade = 1): boolean {
    if (this.count >= this.capacity) return false;
    this.instances.setXYZW(this.count, x, z, size, rotation);
    this.shades.setX(this.count, shade);
    this.count++;
    return true;
  }

  /** Uploads what has been pushed since `clear()`. */
  commit(): void {
    this.mesh.geometry.instanceCount = this.count;
    this.mesh.visible = this.count > 0;
    this.instances.needsUpdate = true;
    this.shades.needsUpdate = true;
  }
}
