/** Names of reserves and lakes as HTML on top of the canvas, which keeps text crisp. */
import type { LatLng } from '../../types/geo';
import type { MapWorld } from '../../types/mapBridge';
import { toScene, type ScenePoint } from '../../utils/mapProjection';
import type { CameraRig } from './cameraRig';

interface Label extends ScenePoint {
  element: HTMLElement;
  id: string;
  kind: 'reserve' | 'lake';
  location: LatLng;
  minZoom: number;
  maxZoom: number;
  width: number;
  height: number;
  shown: boolean;
}

const GAP_PX = 6;

export class Labels {
  private labels: Label[] = [];
  private readonly root: HTMLElement;

  constructor(root: HTMLElement) {
    this.root = root;
  }

  setWorld(world: MapWorld): void {
    this.root.textContent = '';
    const create = (
      kind: Label['kind'],
      area: MapWorld['lakes'][number],
      minZoom: number,
      maxZoom: number,
    ): Label => {
      const element = document.createElement('div');
      element.className = `label ${kind}`;
      element.textContent = area.name;
      this.root.append(element);
      return {
        element, kind, minZoom, maxZoom, id: area.id, location: area.center,
        width: element.offsetWidth, height: element.offsetHeight, shown: false, ...toScene(area.center),
      };
    };
    // Bigger areas are labelled at lower zoom levels and win when labels collide.
    const zoomFor = (areaHa: number): number => 14.6 - Math.log2(Math.max(1, areaHa)) * 0.36;
    const bySize = (a: { areaHa: number }, b: { areaHa: number }): number => b.areaHa - a.areaHa;
    this.labels = [
      ...[...world.reserves].sort(bySize).map((r) => create('reserve', r, zoomFor(r.areaHa), 16.2)),
      ...[...world.lakes].sort(bySize).map((l) => create('lake', l, zoomFor(l.areaHa) + 0.5, 17.5)),
    ];
  }

  /** Decides which labels fit. Called a few times per second. */
  refresh(rig: CameraRig, groundY: (x: number, z: number) => number): void {
    const taken: [l: number, t: number, r: number, b: number][] = [];
    for (const label of this.labels) {
      const { zoom } = rig.view;
      const p = rig.toScreen(label.x, groundY(label.x, label.z), label.z);
      let shown = !!p && zoom >= label.minZoom && zoom <= label.maxZoom && p.depth < rig.distance * 2.4;
      if (shown && p) {
        const w = label.width / 2 + GAP_PX;
        const h = label.height / 2 + GAP_PX;
        const box: (typeof taken)[number] = [p.x - w, p.y - h, p.x + w, p.y + h];
        shown =
          box[2] > 0 && box[0] < rig.width && box[3] > 0 && box[1] < rig.height &&
          !taken.some(([l, t, r, b]) => box[0] < r && box[2] > l && box[1] < b && box[3] > t);
        if (shown) taken.push(box);
      }
      if (shown) label.element.classList.toggle('revealed', groundY(label.x, label.z) > 0);
      if (shown !== label.shown) {
        label.shown = shown;
        label.element.classList.toggle('shown', shown);
      }
    }
  }

  /** Moves the visible labels with the map. Called every frame. */
  update(rig: CameraRig, groundY: (x: number, z: number) => number): void {
    for (const { element, shown, x, z, width, height } of this.labels) {
      if (!shown) continue;
      const p = rig.toScreen(x, groundY(x, z), z);
      if (p) {
        element.style.transform = `translate3d(${(p.x - width / 2).toFixed(1)}px,${(p.y - height / 2).toFixed(1)}px,0)`;
      }
    }
  }

  /** The reserve whose name is under the finger. */
  pick(sx: number, sy: number): { id: string; location: LatLng } | null {
    return (
      this.labels.find(({ element, shown, kind }) => {
        if (!shown || kind !== 'reserve') return false;
        const box = element.getBoundingClientRect();
        return sx >= box.left - 8 && sx <= box.right + 8 && sy >= box.top - 10 && sy <= box.bottom + 10;
      }) ?? null
    );
  }
}
