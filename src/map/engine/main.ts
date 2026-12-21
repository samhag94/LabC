/**
 * Entry point of the map engine that runs inside the WebView. It is bundled
 * together with three.js by `npm run build:map` and never loads anything from
 * the network.
 */
import { Group, Mesh, Scene, WebGLRenderer } from 'three';
import fontUrl from '@fontsource/im-fell-english/files/im-fell-english-latin-400-normal.woff2';
import type { LatLng } from '../../types/geo';
import {
  parseRNMessage,
  type MapToRNMessage,
  type MapWorld,
  type PlayerState,
  type PoiKind,
  type RevealedCircle,
  type RNToMapMessage,
} from '../../types/mapBridge';
import { fromScene, positionToScene, sceneDistance, toScene, type ScenePoint } from '../../utils/mapProjection';
import { isRevealed, shouldShowDetailedPois } from '../../utils/mapVisibility';
import { createDecal } from './billboards';
import { CameraRig } from './cameraRig';
import { Gestures } from './gestures';
import { Labels } from './labels';
import { buildLandData, type LandData } from './landData';
import { Markers } from './markers';
import { createNoiseTexture } from './noise';
import { Player } from './player';
import { RevealMask } from './revealMask';
import { createRibbons } from './ribbons';
import { Scatter } from './scatter';
import { PLATEAU_M, uniforms } from './shared';
import { createCompassRose, MAP_FONT } from './sprites';
import { COMPASS_ROSE, Terrain } from './terrain';
import { Weather } from './weather';

declare global {
  interface Window {
    ReactNativeWebView?: { postMessage(message: string): void };
  }
}

/** Finger distance in CSS pixels that still counts as touching a trail. */
const TRAIL_TAP_PX = 14;
/** Rules for markers and labels are re-evaluated at this interval. */
const REFRESH_S = 0.15;
const CAMERA_MESSAGE_S = 0.12;
/** After this long without touches the frame rate is halved to save battery. */
const IDLE_AFTER_S = 4;

/** Below this frame rate the map is drawn with fewer pixels. */
const MIN_FPS = 42;
const MIN_PIXEL_RATIO = 0.8;

function send(message: MapToRNMessage): void {
  window.ReactNativeWebView?.postMessage(JSON.stringify(message));
}

class MapEngine {
  private readonly renderer: WebGLRenderer;
  private readonly scene = new Scene();
  private readonly rig = new CameraRig();
  private readonly terrain = new Terrain();
  private readonly reveal = new RevealMask();
  private readonly scatter: Scatter;
  private readonly markers: Markers;
  private readonly player: Player;
  private readonly weather: Weather;
  private readonly labels: Labels;
  private readonly worldObjects = new Group();

  private land: LandData | null = null;
  private trails: { id: string; lines: ScenePoint[][] }[] = [];
  private circles: RevealedCircle[] = [];
  private discoveredIds: string[] = [];
  private playerState: PlayerState | null = null;
  /** Changes whenever trees have to be planted again. */
  private version = 0;
  private paused = false;
  private lastFrame = 0;
  private sinceRefresh = 1;
  private sinceCameraMessage = 1;
  private lastCameraMessage = '';
  private idle = 0;
  private skipped = false;
  private pixelRatio = Math.min(window.devicePixelRatio || 1, 2);
  private measured = 0;
  private frames = 0;

  constructor(canvas: HTMLCanvasElement, labelRoot: HTMLElement) {
    this.renderer = new WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    // The shaders already produce sRGB colours.
    this.renderer.outputColorSpace = 'srgb-linear';
    uniforms.uNoise.value = createNoiseTexture();
    uniforms.uReveal.value = this.reveal.texture;

    this.scatter = new Scatter(this.worldObjects);
    this.markers = new Markers(this.worldObjects);
    this.player = new Player(this.worldObjects);
    this.weather = new Weather(this.worldObjects);
    this.labels = new Labels(labelRoot);
    const rose = createDecal({
      texture: createCompassRose(),
      size: 3300,
      renderOrder: 0.5,
      fragment: 'color = texture2D(uTexture, vUv) * 0.85 * (1.0 - mask); color.rgb *= 0.35 + 0.65 * uAmbient / 0.65;',
    });
    rose.own.uCenter.value = { x: COMPASS_ROSE.x, y: COMPASS_ROSE.z };
    this.worldObjects.add(rose.mesh);
    this.scene.add(this.terrain.mesh, this.worldObjects);

    new Gestures(canvas, this.rig, {
      onTap: (x, y) => this.tap(x, y),
      onEmptyTap: (x, y) => {
        const { lat, lng } = fromScene(this.pointUnder(x, y));
        send({ type: 'MAP_TAPPED', lat, lng });
      },
      onInteract: () => (this.idle = 0),
    });

    this.resize();
    window.addEventListener('resize', () => this.resize());
    canvas.addEventListener('webglcontextlost', (event) => {
      event.preventDefault();
      send({ type: 'MAP_ERROR', message: 'webglcontextlost' });
    });
    requestAnimationFrame(this.frame);
  }

  private resize(): void {
    const width = Math.max(1, window.innerWidth);
    const height = Math.max(1, window.innerHeight);
    this.renderer.setPixelRatio(this.pixelRatio);
    this.renderer.setSize(width, height, false);
    this.rig.resize(width, height);
  }

  receive(message: RNToMapMessage): void {
    this.idle = 0;
    switch (message.type) {
      case 'INIT_WORLD':
        return this.setWorld(message.world);
      case 'UPDATE_PLAYER':
        this.playerState = message.player;
        this.player.set(message.player);
        this.markers.setPlayer(message.player);
        this.sinceRefresh = 1;
        return;
      case 'UPDATE_DISCOVERED':
        this.circles = message.circles;
        this.discoveredIds = message.discoveredMonumentIds;
        if (this.reveal.update(message.circles)) this.version++;
        this.markers.setDiscovered(this.discoveredIds, this.circles);
        this.sinceRefresh = 1;
        return;
      case 'UPDATE_WEATHER':
        return this.weather.set(message.effects);
      case 'FOCUS_LOCATION': {
        const { zoom, bearing, instant, follow } = message;
        if (follow) return this.rig.glideTo(toScene(message));
        const change = { ...toScene(message), ...(zoom !== undefined && { zoom }), ...(bearing !== undefined && { bearing }) };
        return this.rig.flyTo(change, instant);
      }
      case 'SET_TILT_MODE':
        return this.rig.setTiltMode(message.mode);
      case 'ZOOM_BY':
        return this.rig.zoomBy(message.delta);
      case 'RESET_NORTH':
        return this.rig.flyTo({ bearing: 0 });
      case 'SET_PAUSED':
        // Resuming twice would start a second render loop.
        if (this.paused === message.paused) return;
        this.paused = message.paused;
        this.lastFrame = 0;
        if (!message.paused) requestAnimationFrame(this.frame);
        return;
    }
  }

  private setWorld(world: MapWorld): void {
    const started = performance.now();
    if (this.land) {
      this.land.landTexture.dispose();
      this.land.heightTexture.dispose();
    }
    this.land = buildLandData(world);
    uniforms.uLand.value = this.land.landTexture;
    uniforms.uHeight.value = this.land.heightTexture;

    const old = this.worldObjects.getObjectByName('ribbons');
    if (old instanceof Mesh) {
      this.worldObjects.remove(old);
      old.geometry.dispose();
    }
    const ribbons = createRibbons(world);
    ribbons.name = 'ribbons';
    this.worldObjects.add(ribbons);

    this.trails = world.trails.map(({ id, lines }) => ({ id, lines: lines.map((line) => line.map(positionToScene)) }));
    this.markers.setWorld(world);
    this.markers.setDiscovered(this.discoveredIds, this.circles);
    this.labels.setWorld(world);
    this.version++;
    this.sinceRefresh = 1;
    this.renderFrame(0);
    send({ type: 'WORLD_READY', buildMs: Math.round(performance.now() - started) });
  }

  /** Same height as `groundAt()` in the shaders. */
  private readonly groundY = (x: number, z: number): number =>
    this.land
      ? this.reveal.maskAt(x, z) * uniforms.uExag.value * (PLATEAU_M + this.land.heightAt(x, z))
      : 0;

  /** The ground under a finger, found by stepping towards the real height. */
  private pointUnder(sx: number, sy: number): ScenePoint {
    let point = this.rig.groundPoint(sx, sy);
    for (let i = 0; i < 4; i++) point = this.rig.groundPoint(sx, sy, this.groundY(point.x, point.z));
    return point;
  }

  private distanceTo(location: LatLng): number | null {
    return this.playerState ? Math.round(sceneDistance(toScene(this.playerState), toScene(location))) : null;
  }

  private tap(sx: number, sy: number): boolean {
    const report = (id: string, kind: PoiKind, location: LatLng): true => {
      const at = fromScene(this.pointUnder(sx, sy));
      send({ type: 'POI_TAPPED', id, kind, at, distanceMeters: this.distanceTo(location) });
      return true;
    };
    const marker = this.markers.pick(sx, sy, this.rig, this.groundY);
    if (marker) return report(marker.id, marker.kind, marker.location);
    const reserve = this.labels.pick(sx, sy);
    if (reserve) return report(reserve.id, 'reserve', reserve.location);
    const trail = this.trailUnder(sx, sy);
    return trail ? report(trail.id, 'trail', fromScene(trail.point)) : false;
  }

  private trailUnder(sx: number, sy: number): { id: string; point: ScenePoint } | null {
    const p = this.pointUnder(sx, sy);
    let best: { id: string; point: ScenePoint } | null = null;
    let bestDistance = TRAIL_TAP_PX * uniforms.uPixel.value * this.rig.distance;
    for (const { id, lines } of this.trails) {
      for (const line of lines) {
        for (let i = 1; i < line.length; i++) {
          const a = line[i - 1]!;
          const b = line[i]!;
          const [dx, dz] = [b.x - a.x, b.z - a.z];
          const t = Math.min(1, Math.max(0, ((p.x - a.x) * dx + (p.z - a.z) * dz) / (dx * dx + dz * dz || 1)));
          const point = { x: a.x + dx * t, z: a.z + dz * t };
          const distance = sceneDistance(p, point);
          if (distance < bestDistance) {
            bestDistance = distance;
            best = { id, point };
          }
        }
      }
    }
    return best;
  }

  private readonly frame = (time: number): void => {
    if (this.paused) return;
    requestAnimationFrame(this.frame);
    const dt = this.lastFrame ? (time - this.lastFrame) / 1000 : 0;
    if (dt > 0 && dt < 0.25) this.idle += dt;
    // Half the frame rate when nobody is touching the map.
    this.skipped = this.idle > IDLE_AFTER_S && !this.rig.isMoving && !this.skipped;
    if (this.skipped) return;
    this.lastFrame = time;
    this.renderFrame(Math.min(dt, 0.1));
    if (this.idle < IDLE_AFTER_S) this.adaptQuality(dt);
  };

  /** Lowers the resolution step by step if the phone cannot keep up. */
  private adaptQuality(dt: number): void {
    // Longer gaps are pauses, not slow frames.
    if (dt <= 0 || dt > 1) return;
    this.measured += dt;
    this.frames++;
    if (this.measured < 1.5) return;
    const fps = this.frames / this.measured;
    if (fps < MIN_FPS && this.pixelRatio > MIN_PIXEL_RATIO) {
      const step = fps < MIN_FPS / 2 ? 0.6 : 0.8;
      this.pixelRatio = Math.max(MIN_PIXEL_RATIO, this.pixelRatio * step);
      this.resize();
    }
    this.frames = this.measured = 0;
  }

  private renderFrame(dt: number): void {
    if (!this.land) return;
    const { rig } = this;
    uniforms.uTime.value += dt;
    this.reveal.animate(dt);
    const ground = this.groundY(rig.view.x, rig.view.z);
    rig.groundY += (ground - rig.groundY) * (dt === 0 ? 1 : 1 - Math.exp(-dt * 6));
    rig.update(dt);
    this.player.update(dt, rig.view.zoom);
    this.terrain.update(rig.view.x, rig.view.z, rig.distance);
    this.scatter.update(rig.view.x, rig.view.z, rig.distance, {
      land: this.land,
      reveal: this.reveal,
      version: this.version,
    });
    this.markers.animate(dt, rig.view.zoom);
    this.weather.update(dt, rig);

    this.sinceRefresh += dt;
    if (this.sinceRefresh > REFRESH_S) {
      this.sinceRefresh = 0;
      this.markers.refresh(rig);
      this.labels.refresh(rig, this.groundY);
    }
    this.labels.update(rig, this.groundY);
    this.sinceCameraMessage += dt;
    if (this.sinceCameraMessage > CAMERA_MESSAGE_S) this.reportCamera();
    this.renderer.render(this.scene, rig.camera);
  }

  private reportCamera(): void {
    this.sinceCameraMessage = 0;
    const { view, tiltMode } = this.rig;
    const center = fromScene(view);
    const message: MapToRNMessage = {
      type: 'CAMERA_CHANGED',
      zoom: Math.round(view.zoom * 100) / 100,
      centerLat: Math.round(center.lat * 1e5) / 1e5,
      centerLng: Math.round(center.lng * 1e5) / 1e5,
      bearing: Math.round(view.bearing),
      tiltMode,
      visiblePoiCount: this.markers.visibleCount,
      showDetailedPois: shouldShowDetailedPois(view.zoom),
    };
    const key = JSON.stringify(message);
    if (key === this.lastCameraMessage) return;
    this.lastCameraMessage = key;
    send(message);
  }

  /** For automated checks in a browser. */
  debug(): Record<string, unknown> {
    const { render, memory } = this.renderer.info;
    return {
      ...this.rig.view,
      pixelRatio: this.pixelRatio,
      calls: render.calls,
      triangles: render.triangles,
      textures: memory.textures,
      monuments: this.markers.visibleCount,
      centerRevealed: isRevealed(fromScene(this.rig.view), this.circles),
    };
  }
}

async function start(): Promise<void> {
  // The font has to be ready before it is painted into textures.
  const font = new FontFace(MAP_FONT, `url(${fontUrl})`);
  await font.load().then(
    (loaded) => document.fonts.add(loaded),
    () => undefined,
  );
  const engine = new MapEngine(
    document.getElementById('map') as HTMLCanvasElement,
    document.getElementById('labels')!,
  );
  const listen = (event: Event): void => {
    const message = parseRNMessage((event as MessageEvent).data);
    if (message) engine.receive(message);
  };
  // iOS dispatches messages on window and Android on document.
  window.addEventListener('message', listen);
  document.addEventListener('message', listen);
  Object.assign(window, { mapDebug: () => engine.debug() });
  send({ type: 'MAP_READY' });
}

window.addEventListener('error', (event) => send({ type: 'MAP_ERROR', message: event.message }));
window.addEventListener('unhandledrejection', (event) =>
  send({ type: 'MAP_ERROR', message: String(event.reason) }),
);
start().catch((error: unknown) => send({ type: 'MAP_ERROR', message: String(error) }));
