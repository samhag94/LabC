/**
 * Uniforms and GLSL functions shared by every material in the scene. Terrain,
 * trails, trees and markers all call the same `groundAt()`, so they stay glued
 * together while the land rises out of the parchment.
 */
import { Color, Vector2, Vector3, Vector4, type IUniform, type Texture } from 'three';
import { WORLD_RECT } from '../../utils/mapProjection';

/** Distance in metres that the reveal texture can express on each side of the edge. */
export const REVEAL_RANGE_M = 160;
/** Width of the band where parchment turns into land. */
export const REVEAL_BAND_M = 26;
/** How far revealed land is lifted above the paper, before exaggeration. */
export const PLATEAU_M = 13;

/** Vertical field of view in degrees. */
export const FOV = 45;

const texture = (): IUniform<Texture | null> => ({ value: null });

export const uniforms = {
  uTime: { value: 0 },
  /** Tileable value noise, four independent channels. */
  uNoise: texture(),
  /** R lake, G nature reserve, B forest, A municipality. */
  uLand: texture(),
  /** R height in metres, G wide lake falloff. */
  uHeight: texture(),
  /** Signed distance to revealed land: R before and G after the latest discovery. */
  uReveal: texture(),
  /** Blend from the old to the new reveal state. */
  uRevealMix: { value: 1 },
  uWorld: {
    value: new Vector4(
      WORLD_RECT.minX,
      WORLD_RECT.minZ,
      1 / (WORLD_RECT.maxX - WORLD_RECT.minX),
      1 / (WORLD_RECT.maxZ - WORLD_RECT.minZ),
    ),
  },
  /** Vertical exaggeration, which grows with camera distance. */
  uExag: { value: 1 },
  uCamDist: { value: 1000 },
  uCamTarget: { value: new Vector2() },
  /** Size in metres of one CSS pixel, per metre of view depth. */
  uPixel: { value: 0.001 },
  uViewport: { value: new Vector2(1, 1) },

  uSunDir: { value: new Vector3(-0.5, 0.75, 0.43).normalize() },
  uSunColor: { value: new Color(1, 1, 1) },
  uAmbient: { value: new Color(0.6, 0.6, 0.6) },
  uHazeColor: { value: new Color(0.85, 0.9, 0.95) },
  uFog: { value: 0 },
  uRain: { value: 0 },
  uFrost: { value: 0 },
  uCloudShadow: { value: 0 },
  uFlash: { value: 0 },
  uWind: { value: new Vector2(1, 0.3) },
};

/** GLSL usable in both vertex and fragment shaders. */
export const COMMON_GLSL = /* glsl */ `
uniform float uTime, uRevealMix, uExag, uCamDist, uPixel;
uniform float uFog, uRain, uFrost, uCloudShadow, uFlash;
uniform sampler2D uNoise, uLand, uHeight, uReveal;
uniform vec4 uWorld;
uniform vec2 uCamTarget, uViewport, uWind;
uniform vec3 uSunDir, uSunColor, uAmbient, uHazeColor;

vec2 landUv(vec2 p) { return (p - uWorld.xy) * uWorld.zw; }

/** Metres inside revealed land; negative outside. */
float revealDepth(vec2 p) {
  vec2 t = texture2D(uReveal, landUv(p)).rg;
  return (mix(t.r, t.g, uRevealMix) - 0.5) * ${(REVEAL_RANGE_M * 2).toFixed(1)};
}
/** 0 on parchment, 1 on fully revealed land. */
float revealMask(vec2 p) { return smoothstep(0.0, ${REVEAL_BAND_M.toFixed(1)}, revealDepth(p)); }

const float PLATEAU = ${PLATEAU_M.toFixed(1)};
float groundAt(vec2 p) {
  return revealMask(p) * uExag * (PLATEAU + texture2D(uHeight, landUv(p)).r);
}
`;

/** GLSL for fragment shaders: light, clouds' shadows and haze. */
export const LIGHT_GLSL = /* glsl */ `
float cloudShade(vec2 p) {
  vec2 uv = p / (uCamDist * 5.0) + uWind * uTime * 0.0012;
  float n = texture2D(uNoise, uv).r * 0.65 + texture2D(uNoise, uv * 2.3).g * 0.35;
  return 1.0 - uCloudShadow * smoothstep(0.46, 0.66, n);
}
vec3 shadeLit(vec3 albedo, vec3 n, float shade) {
  float diffuse = max(dot(n, uSunDir), 0.0) * shade;
  float sky = 0.72 + 0.28 * n.y;
  return albedo * (uAmbient * sky + uSunColor * diffuse * 0.72 + uFlash * vec3(0.75, 0.8, 1.0));
}
vec3 applyHaze(vec3 color, vec3 world) {
  float d = distance(cameraPosition, world) / uCamDist;
  float haze = smoothstep(2.0, 4.6, d) * 0.92;
  haze = max(haze, uFog * (1.0 - exp(-max(d - 0.55, 0.0) * 1.1)) * 0.8);
  return mix(color, uHazeColor + uFlash * 0.25, haze);
}
`;
