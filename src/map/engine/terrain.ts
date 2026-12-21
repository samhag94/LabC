/**
 * The ground: antique parchment where nobody has been, and a living landscape
 * where the player has explored. Both are drawn by one shader, which blends them
 * with the reveal mask, so the parchment really melts into the 3D world.
 */
import { BufferAttribute, BufferGeometry, Mesh, ShaderMaterial, Vector2 } from 'three';
import { toScene, WORLD_RECT } from '../../utils/mapProjection';
import { COMMON_GLSL, LIGHT_GLSL, uniforms } from './shared';

/** Grid cells per side. The grid follows the camera and grows as it backs away. */
const CELLS = 200;
/** The grid never has to be wider than the map sheet, seen from its edge. */
const MAX_EXTENT_M = 34_000;
/** The compass rose sits outside the municipality, south-west of it, where the map is empty. */
export const COMPASS_ROSE = toScene({ lat: 59.1837, lng: 17.9025 });

const vertexShader = /* glsl */ `
${COMMON_GLSL}
uniform vec2 uOrigin;
uniform float uCell;
varying vec3 vWorld;
void main() {
  vec2 p = uOrigin + position.xz * uCell;
  vWorld = vec3(p.x, groundAt(p), p.y);
  gl_Position = projectionMatrix * viewMatrix * vec4(vWorld, 1.0);
}`;

const fragmentShader = /* glsl */ `
${COMMON_GLSL}
${LIGHT_GLSL}
uniform vec2 uRose;
varying vec3 vWorld;

const vec3 INK = vec3(0.27, 0.16, 0.08);

/** Coverage of a line at distance d, w pixels wide. */
float line(float d, float w) { float f = fwidth(d) * w; return 1.0 - smoothstep(f * 0.5, f * 1.1, abs(d)); }

/** Noise with about the same grain on screen at every zoom level. */
float grain(vec2 p, float scale) {
  float level = log2(uCamDist);
  float base = exp2(floor(level));
  float a = texture2D(uNoise, p / (base * scale)).b;
  float b = texture2D(uNoise, p / (base * scale * 2.0)).b;
  return mix(a, b, fract(level));
}

/** Small hand-drawn spruces, one per grid cell where there is forest. */
float treeInk(vec2 p, float size) {
  vec2 cell = floor(p / size);
  vec4 r = textureLod(uNoise, (cell * 37.0 + 0.5) / 256.0, 0.0);
  vec2 center = (cell + 0.5 + (vec2(r.a, fract(r.a * 7.3)) - 0.5) * 0.5) * size;
  if (texture2D(uLand, landUv(center)).b < 0.35 + r.a * 0.3) return 0.0;
  vec2 q = (p - center) / size;
  q.y = -q.y;
  float px = uCamDist * uPixel / size;
  float side = abs(q.x);
  float ink = 0.0;
  for (int i = 0; i < 2; i++) {
    float base = -0.16 + float(i) * 0.17;
    float t = (q.y - base) / 0.26;
    float edge = (1.0 - t) * (0.2 - float(i) * 0.04);
    if (t > 0.0 && t < 1.0) {
      ink = max(ink, 1.0 - smoothstep(px, px * 2.0, abs(side - edge)));
      ink = max(ink, step(0.0, q.x) * step(side, edge) * 0.35);
    }
    if (side < edge + 0.02) ink = max(ink, 1.0 - smoothstep(px, px * 2.0, abs(q.y - base)));
  }
  if (side < 0.02 && q.y < -0.16 && q.y > -0.26) ink = 1.0;
  return ink;
}

vec3 parchment(vec2 p, vec4 land, vec2 height) {
  float blot = texture2D(uNoise, p / 9000.0).r * 0.6 + texture2D(uNoise, p / 2600.0).g * 0.4;
  float fine = grain(p, 0.9);
  vec3 color = mix(vec3(0.965, 0.895, 0.73), vec3(0.87, 0.755, 0.54), smoothstep(0.32, 0.72, blot));
  color *= 0.93 + 0.14 * fine;
  color = mix(color, color * vec3(0.90, 0.86, 0.78), (1.0 - land.a) * 0.75);

  // Reserves get a green wash and an outline, forests small drawn trees.
  color = mix(color, vec3(0.62, 0.66, 0.38), smoothstep(0.25, 0.75, land.g) * (0.30 + 0.12 * fine));
  float outline = line(land.g - 0.5, 1.8) * step(0.02, fwidth(land.g) * 40.0);
  color = mix(color, vec3(0.24, 0.31, 0.13), outline * 0.6);

  float contour = height.r / 7.0;
  float slope = fwidth(contour);
  float contours = (1.0 - smoothstep(slope * 0.6, slope * 1.4, abs(fract(contour) - 0.5)));
  contours *= (1.0 - smoothstep(0.10, 0.28, slope)) * (1.0 - smoothstep(0.02, 0.2, height.g));
  color = mix(color, INK, contours * 0.20);

  // Water with an inked shoreline and echoing lines, as on engraved maps.
  float water = smoothstep(0.42, 0.58, land.r);
  color = mix(color, vec3(0.60, 0.68, 0.61) * (0.92 + 0.14 * fine), water * 0.75);
  float echo = max(line(height.g - 0.72, 1.0), max(line(height.g - 0.85, 1.0), line(height.g - 0.95, 1.0)));
  color = mix(color, vec3(0.22, 0.33, 0.36), echo * water * 0.4);
  float shore = 1.0 - smoothstep(0.0, 1.0, abs(land.r - 0.5) / max(fwidth(land.r) * 1.4, 0.0001));
  color = mix(color, INK, shore * 0.85);

  float level = log2(uCamDist / 26.0);
  float size = exp2(floor(level));
  float drawn = mix(treeInk(p, size), treeInk(p, size * 2.0), smoothstep(0.35, 0.65, fract(level)));
  drawn *= 1.0 - smoothstep(1.3, 2.2, distance(cameraPosition, vWorld) / uCamDist);
  color = mix(color, INK * 1.1, drawn * 0.55 * (1.0 - water));

  // Rhumb lines from the compass rose and a 2 km grid.
  vec2 d = p - uRose;
  float turn = atan(d.y, d.x) / 6.2831853 * 32.0;
  float ray = abs(fract(turn + 0.5) - 0.5);
  float rays = 1.0 - smoothstep(0.4, 1.1, ray * length(d) * 0.19635 / (uPixel * uCamDist));
  color = mix(color, vec3(0.50, 0.25, 0.12), rays * 0.15 * smoothstep(900.0, 1800.0, length(d)));
  vec2 g = abs(fract(p / 2000.0 + 0.5) - 0.5) / fwidth(p / 2000.0);
  color = mix(color, INK, (1.0 - smoothstep(0.3, 1.0, min(g.x, g.y))) * 0.12);
  return color;
}

/** Metres to the edge of the sheet; negative outside. */
float sheetEdge(vec2 p) {
  vec2 lo = p - vec2(${WORLD_RECT.minX.toFixed(1)}, ${WORLD_RECT.minZ.toFixed(1)});
  vec2 hi = vec2(${WORLD_RECT.maxX.toFixed(1)}, ${WORLD_RECT.maxZ.toFixed(1)}) - p;
  return min(min(lo.x, lo.y), min(hi.x, hi.y));
}

vec3 frame(vec3 color, vec2 p, float edge) {
  float inside = step(420.0, edge) * step(edge, 560.0);
  vec2 lo = p - uWorld.xy;
  bool alongX = min(lo.y, 1.0 / uWorld.w - lo.y) < 600.0;
  float along = alongX ? p.x : p.y;
  float block = step(0.5, fract(along / 1600.0));
  color = mix(color, mix(vec3(0.93, 0.84, 0.65), INK, block), inside * 0.85);
  float lines = max(max(line(edge - 420.0, 1.6), line(edge - 560.0, 1.6)), line(edge - 640.0, 1.0));
  return mix(color, INK, lines * 0.8);
}

/** Expanding rings from raindrops. */
float ripples(vec2 p) {
  float size = max(3.0, uCamDist * 0.035);
  float sum = 0.0;
  for (int i = 0; i < 2; i++) {
    vec2 q = p / size + float(i) * 17.3;
    vec2 cell = floor(q);
    vec4 r = textureLod(uNoise, (cell * 53.0 + 0.5) / 256.0, 0.0);
    float t = fract(uTime * (0.7 + r.g * 0.5) + r.a);
    float d = length(fract(q) - 0.5 - (r.ga - 0.5) * 0.4);
    sum += (1.0 - smoothstep(0.0, 0.05, abs(d - t * 0.36))) * (1.0 - t) * step(r.b, 0.45 + uRain * 0.3);
  }
  return sum;
}

vec3 waterColor(vec2 p, float depth, float shade) {
  float s = uCamDist * 0.16 + 60.0;
  float w1 = texture2D(uNoise, p / s + vec2(uTime * 0.012, uTime * 0.007)).g;
  float w2 = texture2D(uNoise, p / (s * 0.6) - vec2(uTime * 0.009, -uTime * 0.012)).g;
  float wave = w1 + w2 - 1.0;
  vec3 color = mix(vec3(0.33, 0.80, 0.80), vec3(0.06, 0.43, 0.68), smoothstep(0.35, 0.95, depth));
  color += wave * 0.12;
  float foam = smoothstep(0.62, 0.5, depth) * smoothstep(0.0, 0.14, sin(depth * 60.0 - uTime * 1.6) + wave * 2.0 - 0.2);
  color = mix(color, vec3(0.93, 1.0, 0.98), foam * 0.5);
  float sparkle = smoothstep(0.27, 0.34, wave) * shade;
  vec3 light = uAmbient * 0.95 + uSunColor * 0.42 * shade + uFlash * 0.6;
  return color * light + sparkle * uSunColor * 0.38 * (1.0 - uRain);
}

// Large facets give the low-poly look, the height map gives soft hills.
vec3 landscape(vec2 p, vec4 land, vec2 height, float mask, vec3 facet) {
  vec2 e = vec2(32.0, 0.0);
  float hx = texture2D(uHeight, landUv(p + e.xy)).r - height.r;
  float hz = texture2D(uHeight, landUv(p + e.yx)).r - height.r;
  vec3 soft = normalize(vec3(-hx * uExag, e.x, -hz * uExag));
  vec3 n = normalize(mix(soft, facet, 0.45));
  float shade = cloudShade(p);

  float broad = texture2D(uNoise, p / 1700.0).g;
  float fine = grain(p, 0.5);
  vec3 meadow = mix(vec3(0.52, 0.80, 0.28), vec3(0.74, 0.86, 0.36), smoothstep(0.35, 0.65, broad));
  vec3 forest = mix(vec3(0.13, 0.46, 0.21), vec3(0.24, 0.60, 0.25), smoothstep(0.3, 0.7, broad));
  float reserve = smoothstep(0.2, 0.8, land.g);
  vec3 color = mix(meadow, forest, max(reserve * 0.88, land.b * 0.6));
  color = mix(color, color * vec3(1.18, 1.14, 0.86), smoothstep(22.0, 42.0, height.r));
  color *= 0.86 + 0.28 * fine;
  // Wild flowers in the meadows when close.
  float flower = step(0.965, textureLod(uNoise, floor(p / 1.6) * 0.1371, 0.0).a) * (1.0 - reserve);
  color = mix(color, vec3(1.0, 0.86, 0.35), flower * (1.0 - smoothstep(300.0, 900.0, uCamDist)) * 0.8);
  // Frost settles unevenly and leaves the greenery showing through.
  float frost = uFrost * smoothstep(0.25, 0.6, fine * 0.5 + n.y * 0.42 + broad * 0.2);
  color = mix(color, vec3(0.93, 0.96, 1.0), frost * 0.82);
  // The rim where the land breaks out of the paper is bare earth.
  float rim = 1.0 - smoothstep(0.35, 0.8, mask);
  color = mix(color, vec3(0.62, 0.42, 0.24) * (0.8 + 0.4 * fine), rim * 0.85 * (1.0 - uFrost * 0.4));
  color = mix(color, vec3(0.95, 0.85, 0.60), smoothstep(0.12, 0.42, land.r) * (1.0 - rim * 0.5));
  color *= 1.0 - uRain * 0.14;
  color = shadeLit(color, n, shade);
  color = mix(color, waterColor(p, land.r * 0.45 + height.g * 0.55, shade), smoothstep(0.44, 0.56, land.r));
  if (uRain > 0.01) color += ripples(p) * uRain * mix(0.07, 0.28, step(0.5, land.r));
  return color;
}

void main() {
  vec2 p = vWorld.xz;
  float tear = (texture2D(uNoise, p / 1500.0).g - 0.5) * 260.0 + (texture2D(uNoise, p / 300.0).g - 0.5) * 60.0;
  float edge = sheetEdge(p) + tear - 60.0;

  // The table under the map.
  float plank = texture2D(uNoise, vec2(p.x / 9000.0, p.y / 700.0)).g;
  vec3 table = mix(vec3(0.17, 0.10, 0.06), vec3(0.27, 0.17, 0.10), plank);
  table *= 0.45 + 0.55 * smoothstep(0.0, 900.0, -edge);
  table *= 0.75 + 0.25 * step(0.02, fract(p.y / 2400.0));
  if (edge < 0.0) {
    gl_FragColor = vec4(applyHaze(table * (uAmbient + 0.3), vWorld), 1.0);
    return;
  }

  vec2 uv = landUv(p);
  vec4 land = texture2D(uLand, uv);
  vec2 height = texture2D(uHeight, uv).rg;
  float depth = revealDepth(p);
  float mask = revealMask(p);

  // Derivatives are only defined outside branches.
  vec3 facet = cross(dFdy(vWorld), dFdx(vWorld));
  facet = facet * sign(facet.y) / max(length(facet), 1e-6) + vec3(0.0, 1e-4, 0.0);

  vec3 color = vec3(0.0);
  if (mask < 0.6) {
    vec3 paper = frame(parchment(p, land, height), p, sheetEdge(p));
    float burn = 1.0 - smoothstep(0.0, 260.0, edge);
    paper = mix(paper, vec3(0.30, 0.17, 0.08), burn * 0.75);
    // The paper scorches slightly where the land breaks through.
    paper = mix(paper, paper * vec3(0.72, 0.56, 0.40), smoothstep(-55.0, 0.0, depth) * 0.75);
    vec3 light = mix(vec3(1.0), uAmbient * 0.75 + uSunColor * 0.45 * cloudShade(p), 0.62);
    paper *= light + uFlash * 0.35;
    paper = mix(paper, paper * vec3(0.94, 0.99, 1.08) + 0.03, uFrost * 0.6);
    if (uRain > 0.01) paper -= ripples(p) * uRain * 0.10;
    color = paper;
  }
  if (mask > 0.0) {
    color = mix(color, landscape(p, land, height, mask, facet), smoothstep(0.02, 0.45, mask));
  }

  // Swirling mist along the border between the known and the unknown.
  // The reveal texture only knows distances up to 160 m.
  float reach = clamp(uCamDist / 1500.0, 1.0, 3.2);
  float band = smoothstep(-46.0 * reach, -6.0, depth) * (1.0 - smoothstep(-2.0, 12.0, depth));
  if (band > 0.001) {
    float s = 130.0 * reach;
    vec2 swirl = vec2(texture2D(uNoise, p / (s * 3.0) + uTime * 0.008).r, texture2D(uNoise, p / (s * 3.0) - uTime * 0.007).g);
    float mist = texture2D(uNoise, p / (s * 2.0) + swirl * 0.35 + uTime * 0.01).g;
    color = mix(color, vec3(1.0, 0.985, 0.94) * (uAmbient * 0.55 + 0.62), band * smoothstep(0.30, 0.72, mist) * 0.9);
  }
  gl_FragColor = vec4(applyHaze(color, vWorld), 1.0);
}`;

export class Terrain {
  readonly mesh: Mesh<BufferGeometry, ShaderMaterial>;
  private readonly own = {
    uOrigin: { value: new Vector2() },
    uCell: { value: 1 },
    uRose: { value: new Vector2(COMPASS_ROSE.x, COMPASS_ROSE.z) },
  };

  constructor() {
    const side = CELLS + 1;
    const positions = new Float32Array(side * side * 3);
    const indices = new Uint16Array(CELLS * CELLS * 6);
    for (let z = 0, i = 0; z < side; z++) {
      for (let x = 0; x < side; x++, i += 3) {
        positions[i] = x - CELLS / 2;
        positions[i + 2] = z - CELLS / 2;
      }
    }
    for (let z = 0, i = 0; z < CELLS; z++) {
      for (let x = 0; x < CELLS; x++, i += 6) {
        const a = z * side + x;
        indices.set([a, a + side, a + 1, a + 1, a + side, a + side + 1], i);
      }
    }
    // The outermost cells reach far out, so that the table never ends on screen.
    for (let i = 0; i < positions.length; i++) {
      if (Math.abs(positions[i]!) === CELLS / 2) positions[i]! *= 8;
    }
    const geometry = new BufferGeometry();
    geometry.setAttribute('position', new BufferAttribute(positions, 3));
    geometry.setIndex(new BufferAttribute(indices, 1));
    this.mesh = new Mesh(
      geometry,
      new ShaderMaterial({ uniforms: { ...uniforms, ...this.own }, vertexShader, fragmentShader }),
    );
    this.mesh.frustumCulled = false;
  }

  /** Moves the grid under the camera in whole cells, so that vertices stay put. */
  update(x: number, z: number, distance: number): void {
    const extent = Math.min(distance * 6.4, MAX_EXTENT_M);
    const cell = 2 ** (Math.ceil(Math.log2(extent / CELLS) * 2) / 2);
    this.own.uCell.value = cell;
    this.own.uOrigin.value.set(Math.round(x / cell) * cell, Math.round(z / cell) * cell);
  }
}
