/** Touch control: one finger pans, two fingers zoom, rotate and tilt. */
import type { CameraRig } from './cameraRig';
import type { ScenePoint } from '../../utils/mapProjection';

const TAP_MAX_MS = 350;
const TAP_MAX_MOVE_PX = 10;
const DOUBLE_TAP_MS = 260;
/** Two fingers that have moved this far together vertically mean tilting. */
const TILT_START_PX = 14;

interface Finger {
  x: number;
  y: number;
}

interface Handlers {
  onTap(x: number, y: number): boolean;
  /** A tap on nothing, reported once it is certain not to be a double tap. */
  onEmptyTap(x: number, y: number): void;
  onInteract(): void;
}

export class Gestures {
  private readonly fingers = new Map<number, Finger>();
  private readonly rig: CameraRig;
  private readonly handlers: Handlers;
  private grabbed: ScenePoint | null = null;
  private mode: 'none' | 'pan' | 'undecided' | 'pinch' | 'tilt' = 'none';
  private start = { time: 0, x: 0, y: 0, moved: false, twoFingers: false };
  private pinch = { distance: 1, angle: 0, x: 0, y: 0, zoom: 0 };
  private velocity = { x: 0, z: 0, time: 0 };
  private pendingTap: number | undefined;

  constructor(element: HTMLElement, rig: CameraRig, handlers: Handlers) {
    this.rig = rig;
    this.handlers = handlers;
    element.addEventListener('pointerdown', (event) => {
      element.setPointerCapture?.(event.pointerId);
      this.down(event);
    });
    element.addEventListener('pointermove', (event) => this.move(event));
    element.addEventListener('pointerup', (event) => this.up(event, false));
    element.addEventListener('pointercancel', (event) => this.up(event, true));
    // For development in a desktop browser.
    element.addEventListener(
      'wheel',
      (event) => {
        event.preventDefault();
        rig.zoomTo(rig.view.zoom - event.deltaY * 0.002);
        handlers.onInteract();
      },
      { passive: false },
    );
  }

  private down(event: PointerEvent): void {
    this.fingers.set(event.pointerId, { x: event.clientX, y: event.clientY });
    this.rig.stop();
    this.handlers.onInteract();
    if (this.fingers.size === 1) {
      this.start = { time: event.timeStamp, x: event.clientX, y: event.clientY, moved: false, twoFingers: false };
      this.beginPan();
    } else if (this.fingers.size === 2) {
      this.start.twoFingers = true;
      this.beginPinch();
    }
  }

  private beginPan(): void {
    const [finger] = this.fingers.values();
    if (!finger) return;
    this.mode = 'pan';
    this.grabbed = this.rig.groundPoint(finger.x, finger.y);
    this.velocity = { x: 0, z: 0, time: 0 };
  }

  private measure(): { distance: number; angle: number; x: number; y: number } {
    const [a, b] = [...this.fingers.values()] as [Finger, Finger];
    return {
      distance: Math.max(20, Math.hypot(b.x - a.x, b.y - a.y)),
      angle: (Math.atan2(b.y - a.y, b.x - a.x) * 180) / Math.PI,
      x: (a.x + b.x) / 2,
      y: (a.y + b.y) / 2,
    };
  }

  private beginPinch(): void {
    this.mode = 'undecided';
    this.pinch = { ...this.measure(), zoom: this.rig.view.zoom };
    this.grabbed = this.rig.groundPoint(this.pinch.x, this.pinch.y);
  }

  private move(event: PointerEvent): void {
    const finger = this.fingers.get(event.pointerId);
    if (!finger) return;
    finger.x = event.clientX;
    finger.y = event.clientY;
    if (Math.hypot(event.clientX - this.start.x, event.clientY - this.start.y) > TAP_MAX_MOVE_PX) {
      this.start.moved = true;
    }
    this.handlers.onInteract();
    if (this.fingers.size >= 2) this.moveTwo();
    else if (this.mode === 'pan' && this.start.moved) this.pan(finger, event.timeStamp);
  }

  /** Moves the camera so that the grabbed point stays under the finger. */
  private follow(x: number, y: number): ScenePoint {
    this.rig.update(0);
    const now = this.rig.groundPoint(x, y);
    const grabbed = this.grabbed ?? now;
    const limit = this.rig.distance * 0.6;
    const clamp = (value: number): number => Math.min(limit, Math.max(-limit, value));
    const step = { x: clamp(grabbed.x - now.x), z: clamp(grabbed.z - now.z) };
    this.rig.moveBy(step.x, step.z);
    this.rig.update(0);
    return step;
  }

  private pan(finger: Finger, time: number): void {
    const step = this.follow(finger.x, finger.y);
    const dt = Math.max(0.004, (time - this.velocity.time) / 1000);
    if (this.velocity.time > 0 && dt < 0.1) {
      this.velocity.x = this.velocity.x * 0.6 + (step.x / dt) * 0.4;
      this.velocity.z = this.velocity.z * 0.6 + (step.z / dt) * 0.4;
    }
    this.velocity.time = time;
  }

  private moveTwo(): void {
    const now = this.measure();
    const scale = now.distance / this.pinch.distance;
    const turn = ((now.angle - this.pinch.angle + 540) % 360) - 180;
    const dy = now.y - this.pinch.y;
    if (this.mode === 'undecided') {
      if (Math.abs(scale - 1) > 0.07 || Math.abs(turn) > 7) this.mode = 'pinch';
      else if (Math.abs(dy) > TILT_START_PX) this.mode = 'tilt';
      else return;
      this.pinch = { ...now, zoom: this.rig.view.zoom };
      this.grabbed = this.rig.groundPoint(now.x, now.y);
      return;
    }
    if (this.mode === 'tilt') {
      this.rig.tiltBy(-dy * 0.28);
      this.pinch.y = now.y;
      this.rig.update(0);
      return;
    }
    this.rig.zoomTo(this.rig.zoomFromScale(this.pinch.zoom, scale));
    this.rig.turnBy(-turn);
    this.pinch.angle = now.angle;
    this.follow(now.x, now.y);
  }

  private up(event: PointerEvent, cancelled: boolean): void {
    if (!this.fingers.delete(event.pointerId)) return;
    this.handlers.onInteract();
    if (this.fingers.size === 1) {
      this.beginPan();
      return;
    }
    if (this.fingers.size > 0) return;
    const { time, moved, twoFingers } = this.start;
    this.mode = 'none';
    if (cancelled) return;
    if (!moved && !twoFingers && event.timeStamp - time < TAP_MAX_MS) this.tap(event.clientX, event.clientY);
    else if (moved && event.timeStamp - this.velocity.time < 60) this.rig.fling(this.velocity.x, this.velocity.z);
  }

  private tap(x: number, y: number): void {
    if (this.pendingTap !== undefined) {
      window.clearTimeout(this.pendingTap);
      this.pendingTap = undefined;
      const point = this.rig.groundPoint(x, y);
      const { view } = this.rig;
      this.rig.flyTo({ zoom: view.zoom + 1, x: (view.x + point.x) / 2, z: (view.z + point.z) / 2 });
      return;
    }
    if (this.handlers.onTap(x, y)) return;
    this.pendingTap = window.setTimeout(() => {
      this.pendingTap = undefined;
      this.handlers.onEmptyTap(x, y);
    }, DOUBLE_TAP_MS);
  }
}
