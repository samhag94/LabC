/** The map camera: a point on the ground seen from a distance, angle and bearing. */
import { MathUtils, PerspectiveCamera, Vector3 } from 'three';
import type { TiltMode } from '../../types/mapBridge';
import {
  clampToWorld,
  clampZoom,
  distanceToZoom,
  normalizeBearing,
  sceneDistance,
  zoomToDistance,
  type ScenePoint,
} from '../../utils/mapProjection';
import type { Viewport } from '../../utils/mapVisibility';
import { FOV, uniforms } from './shared';

/** Degrees from straight down. */
const TILT_3D = 52;
const MAX_TILT = 64;
/** Rays towards the horizon are cut off at this many camera distances. */
const HORIZON = 4;
/** How fast the camera catches up with a walking player. Same as the figure. */
const GLIDE_PER_S = 5;

interface View {
  x: number;
  z: number;
  zoom: number;
  bearing: number;
  tilt: number;
}

interface Flight {
  from: View;
  to: View;
  elapsed: number;
  duration: number;
  /** Zoom levels to back out half-way through long flights. */
  arc: number;
}

const easeInOut = (t: number): number => t * t * (3 - 2 * t);
/** Signed shortest turn from a to b in degrees. */
const turn = (a: number, b: number): number => ((b - a + 540) % 360) - 180;

export class CameraRig {
  readonly camera = new PerspectiveCamera(FOV, 1, 1, 10_000);
  readonly view: View = { x: 0, z: 0, zoom: 12, bearing: 0, tilt: TILT_3D };
  private flight: Flight | null = null;
  /** Where the camera glides while it follows a walking player. */
  private goal: ScenePoint | null = null;
  private velocity: ScenePoint = { x: 0, z: 0 };
  private readonly ray = new Vector3();
  /** Terrain height under the target, so that close-ups do not cut into hills. */
  groundY = 0;
  width = 1;
  height = 1;

  get distance(): number {
    return zoomToDistance(this.view.zoom);
  }

  get tiltMode(): TiltMode {
    return this.view.tilt < 15 ? '2d' : '3d';
  }

  get isMoving(): boolean {
    return this.flight !== null || this.goal !== null || Math.hypot(this.velocity.x, this.velocity.z) > this.distance * 0.01;
  }

  resize(width: number, height: number): void {
    this.width = width;
    this.height = height;
    this.camera.aspect = width / height;
    uniforms.uViewport.value.set(width, height);
    uniforms.uPixel.value = (2 * Math.tan(MathUtils.degToRad(FOV / 2))) / height;
  }

  /** Animates to a new view. Values that are left out stay as they are. */
  flyTo(change: Partial<View>, instant = false): void {
    // Repeated button presses build on where the camera is going, not where it is.
    const start = this.flight?.to ?? this.view;
    this.goal = null;
    const to = { ...start, ...change };
    Object.assign(to, clampToWorld(to));
    to.zoom = clampZoom(to.zoom);
    this.velocity = { x: 0, z: 0 };
    if (instant) {
      this.flight = null;
      Object.assign(this.view, to);
      return;
    }
    const from = { ...this.view };
    const screens = sceneDistance(from, to) / Math.min(zoomToDistance(from.zoom), zoomToDistance(to.zoom));
    this.flight = {
      from,
      to,
      elapsed: 0,
      duration: Math.min(2.2, 0.45 + screens * 0.25),
      arc: screens > 2 ? Math.min(2.5, Math.log2(screens)) : 0,
    };
  }

  /**
   * Follows a moving point. A flight would start from standstill each time it is
   * called, which jerks; this keeps a steady speed however often it is called.
   */
  glideTo(point: ScenePoint): void {
    const to = clampToWorld(point);
    if (this.flight) {
      // A zoom or jump in progress lands on the player's latest position.
      Object.assign(this.flight.to, to);
      return;
    }
    if (sceneDistance(this.view, to) > this.distance) return this.flyTo(to);
    this.velocity = { x: 0, z: 0 };
    this.goal = to;
  }

  /** Steps the zoom; quick repeated presses add up. */
  zoomBy(delta: number): void {
    this.flyTo({ zoom: (this.flight?.to ?? this.view).zoom + delta });
  }

  setTiltMode(mode: TiltMode): void {
    this.flyTo({ tilt: mode === '3d' ? TILT_3D : 0 });
  }

  /** Called when a finger touches the map. */
  stop(): void {
    this.flight = null;
    this.goal = null;
    this.velocity = { x: 0, z: 0 };
  }

  moveBy(dx: number, dz: number): void {
    Object.assign(this.view, clampToWorld({ x: this.view.x + dx, z: this.view.z + dz }));
  }

  fling(vx: number, vz: number): void {
    const speed = Math.hypot(vx, vz);
    const limit = this.distance * 4;
    const scale = speed > limit ? limit / speed : 1;
    this.velocity = { x: vx * scale, z: vz * scale };
  }

  zoomTo(zoom: number): void {
    this.view.zoom = clampZoom(zoom);
  }

  turnBy(degrees: number): void {
    this.view.bearing = normalizeBearing(this.view.bearing + degrees);
  }

  tiltBy(degrees: number): void {
    this.view.tilt = MathUtils.clamp(this.view.tilt + degrees, 0, MAX_TILT);
  }

  update(dt: number): void {
    const { view, flight } = this;
    if (flight) {
      flight.elapsed += dt;
      const t = Math.min(1, flight.elapsed / flight.duration);
      const k = easeInOut(t);
      const { from, to } = flight;
      view.x = MathUtils.lerp(from.x, to.x, k);
      view.z = MathUtils.lerp(from.z, to.z, k);
      view.zoom = clampZoom(MathUtils.lerp(from.zoom, to.zoom, k) - flight.arc * Math.sin(Math.PI * k));
      view.bearing = normalizeBearing(from.bearing + turn(from.bearing, to.bearing) * k);
      view.tilt = MathUtils.lerp(from.tilt, to.tilt, k);
      if (t === 1) this.flight = null;
    } else if (this.goal) {
      const ease = 1 - Math.exp(-dt * GLIDE_PER_S);
      view.x += (this.goal.x - view.x) * ease;
      view.z += (this.goal.z - view.z) * ease;
      if (sceneDistance(view, this.goal) < 0.05) this.goal = null;
    } else if (this.isMoving) {
      this.moveBy(this.velocity.x * dt, this.velocity.z * dt);
      const drag = Math.exp(-dt * 4.5);
      this.velocity.x *= drag;
      this.velocity.z *= drag;
    }
    this.apply();
  }

  /** Positions the three.js camera and updates the uniforms that depend on it. */
  private apply(): void {
    const { view, camera, distance } = this;
    const tilt = MathUtils.degToRad(view.tilt);
    const bearing = MathUtils.degToRad(view.bearing);
    const back = Math.sin(tilt) * distance;
    camera.position.set(
      view.x - Math.sin(bearing) * back,
      this.groundY + Math.cos(tilt) * distance,
      view.z + Math.cos(bearing) * back,
    );
    // "Up" is the bearing itself, which also works when looking straight down.
    camera.up.set(Math.sin(bearing), 0.0001, -Math.cos(bearing));
    camera.lookAt(view.x, this.groundY, view.z);
    camera.near = distance * 0.04;
    camera.far = distance * 14;
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld();
    uniforms.uCamDist.value = distance;
    uniforms.uCamTarget.value.set(view.x, view.z);
    uniforms.uExag.value = MathUtils.clamp(distance / 620, 0.42, 9);
  }

  /** Where a screen point meets the horizontal plane at height `y`. */
  groundPoint(sx: number, sy: number, y = this.groundY): ScenePoint {
    const { camera, ray } = this;
    ray.set((sx / this.width) * 2 - 1, 1 - (sy / this.height) * 2, 0.5).unproject(camera);
    ray.sub(camera.position).normalize();
    const reach = this.distance * HORIZON;
    const t = ray.y < -0.001 ? Math.min(reach, (y - camera.position.y) / ray.y) : reach;
    return { x: camera.position.x + ray.x * t, z: camera.position.z + ray.z * t };
  }

  /** The part of the ground that is on screen. */
  viewport(): Viewport {
    return [
      this.groundPoint(0, 0),
      this.groundPoint(this.width, 0),
      this.groundPoint(this.width, this.height),
      this.groundPoint(0, this.height),
    ];
  }

  /** Screen position in CSS pixels, or null behind the camera. */
  toScreen(x: number, y: number, z: number): { x: number; y: number; depth: number } | null {
    const p = this.ray.set(x, y, z).applyMatrix4(this.camera.matrixWorldInverse);
    const depth = -p.z;
    if (depth <= this.camera.near) return null;
    p.applyMatrix4(this.camera.projectionMatrix);
    return { x: ((p.x + 1) / 2) * this.width, y: ((1 - p.y) / 2) * this.height, depth };
  }

  zoomFromScale(startZoom: number, scale: number): number {
    return distanceToZoom(zoomToDistance(startZoom) / scale);
  }
}
