/** Textures drawn with canvas 2D: the "?" crest, flame emblem, glow and compass rose. */
import { CanvasTexture, LinearFilter, LinearMipmapLinearFilter } from 'three';

export const MAP_FONT = 'Fell';

type Draw = (g: CanvasRenderingContext2D, size: number) => void;

function draw(size: number, paint: Draw): CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const g = canvas.getContext('2d')!;
  g.lineJoin = g.lineCap = 'round';
  paint(g, size);
  const texture = new CanvasTexture(canvas);
  texture.minFilter = LinearMipmapLinearFilter;
  texture.magFilter = LinearFilter;
  texture.premultiplyAlpha = true;
  return texture;
}

/** Shield with a question mark. `active` is the golden version within reach. */
export const createCrest = (active: boolean): CanvasTexture =>
  draw(192, (g) => {
    const shield = (inset: number): void => {
      const [l, r, t, b] = [30 + inset, 162 - inset, 16 + inset, 186 - inset * 1.3];
      g.beginPath();
      g.moveTo(l, t + 12);
      g.quadraticCurveTo((l + 96) / 2, t + 14, 96, t);
      g.quadraticCurveTo((r + 96) / 2, t + 14, r, t + 12);
      g.quadraticCurveTo(r + 4, 120, 96, b);
      g.quadraticCurveTo(l - 4, 120, l, t + 12);
      g.closePath();
    };
    g.shadowColor = 'rgba(40,20,5,.55)';
    g.shadowBlur = 8;
    g.shadowOffsetY = 3;
    shield(0);
    g.fillStyle = active ? '#7a4a08' : '#5b3a1a';
    g.fill();
    g.shadowColor = 'transparent';
    shield(8);
    const fill = g.createLinearGradient(40, 20, 150, 180);
    const stops = active ? ['#fff6c2', '#ffd24a', '#f0a020'] : ['#f8ebc6', '#e6cb8d', '#c9a35c'];
    stops.forEach((color, i) => fill.addColorStop(i / 2, color));
    g.fillStyle = fill;
    g.fill();
    shield(16);
    g.lineWidth = 3;
    g.strokeStyle = active ? '#b36b08' : '#8d6630';
    g.stroke();
    g.fillStyle = active ? '#6b2f04' : '#4a2a10';
    g.font = `bold 122px ${MAP_FONT}, Georgia, serif`;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText('?', 96, 94);
  });

const flamePath = (g: CanvasRenderingContext2D, x: number, y: number, s: number): void => {
  g.beginPath();
  g.moveTo(x, y);
  g.bezierCurveTo(x - 46 * s, y - 6 * s, x - 42 * s, y - 52 * s, x - 14 * s, y - 76 * s);
  g.bezierCurveTo(x - 14 * s, y - 58 * s, x - 4 * s, y - 56 * s, x - 2 * s, y - 64 * s);
  g.bezierCurveTo(x + 2 * s, y - 86 * s, x - 4 * s, y - 98 * s, x - 8 * s, y - 108 * s);
  g.bezierCurveTo(x + 24 * s, y - 92 * s, x + 50 * s, y - 40 * s, x + 32 * s, y - 14 * s);
  g.bezierCurveTo(x + 24 * s, y - 3 * s, x + 12 * s, y, x, y);
  g.closePath();
};

/** Round seal with a campfire, for firepits on the parchment. */
export const createFlameEmblem = (): CanvasTexture =>
  draw(192, (g) => {
    g.shadowColor = 'rgba(40,20,5,.5)';
    g.shadowBlur = 8;
    g.shadowOffsetY = 3;
    g.beginPath();
    g.arc(96, 98, 80, 0, Math.PI * 2);
    g.fillStyle = '#5b2a12';
    g.fill();
    g.shadowColor = 'transparent';
    g.beginPath();
    g.arc(96, 98, 70, 0, Math.PI * 2);
    g.fillStyle = '#f7e6bd';
    g.fill();
    g.lineWidth = 11;
    g.strokeStyle = '#5b2a12';
    for (const [x1, y1, x2, y2] of [[58, 146, 134, 126], [58, 126, 134, 146]] as const) {
      g.beginPath();
      g.moveTo(x1, y1);
      g.lineTo(x2, y2);
      g.stroke();
    }
    flamePath(g, 96, 134, 0.94);
    g.fillStyle = '#d8431c';
    g.fill();
    flamePath(g, 97, 132, 0.55);
    g.fillStyle = '#ffb52e';
    g.fill();
  });

/** Soft round light. */
export const createGlow = (): CanvasTexture =>
  draw(128, (g) => {
    const light = g.createRadialGradient(64, 64, 0, 64, 64, 64);
    light.addColorStop(0, 'rgba(255,255,255,1)');
    light.addColorStop(0.3, 'rgba(255,255,255,.42)');
    light.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = light;
    g.fillRect(0, 0, 128, 128);
  });

/** Column of light that rises from a monument within reach. */
export const createBeam = (): CanvasTexture =>
  draw(128, (g) => {
    for (let y = 0; y < 128; y++) {
      const light = g.createLinearGradient(34, 0, 94, 0);
      // Strongest a bit above the ground, so that it has no hard lower edge.
      const strength = (y / 128) ** 1.4 * Math.min(1, (127 - y) / 34);
      light.addColorStop(0, 'rgba(255,255,255,0)');
      light.addColorStop(0.5, `rgba(255,255,255,${strength})`);
      light.addColorStop(1, 'rgba(255,255,255,0)');
      g.fillStyle = light;
      g.fillRect(0, y, 128, 1);
    }
  });

export const createBolt = (): CanvasTexture =>
  draw(256, (g) => {
    const path = [[150, 0], [118, 62], [146, 74], [104, 138], [132, 148], [96, 256]] as const;
    const branch = [[104, 138], [78, 168], [84, 176], [62, 212]] as const;
    for (const [width, color] of [[22, 'rgba(150,170,255,.25)'], [10, 'rgba(200,215,255,.6)'], [4, '#fff']] as const) {
      g.strokeStyle = color;
      for (const [points, scale] of [[path, 1], [branch, 0.5]] as const) {
        g.lineWidth = width * scale;
        g.beginPath();
        points.forEach(([x, y]) => g.lineTo(x, y));
        g.stroke();
      }
    }
  });

/** Sixteen-pointed compass rose with Swedish directions. */
export const createCompassRose = (): CanvasTexture =>
  draw(768, (g, size) => {
    const c = size / 2;
    const ink = '#4a2a12';
    const ring = (radius: number, width: number): void => {
      g.beginPath();
      g.arc(c, c, radius, 0, Math.PI * 2);
      g.lineWidth = width;
      g.strokeStyle = ink;
      g.stroke();
    };
    [[262, 5], [248, 2], [150, 2], [92, 4]].forEach(([radius, width]) => ring(radius!, width!));
    for (let i = 0; i < 72; i++) {
      const a = (i / 72) * Math.PI * 2;
      g.lineWidth = 2;
      g.beginPath();
      g.moveTo(c + Math.cos(a) * 248, c + Math.sin(a) * 248);
      g.lineTo(c + Math.cos(a) * (i % 6 ? 254 : 262), c + Math.sin(a) * (i % 6 ? 254 : 262));
      g.stroke();
    }
    const points = (count: number, offset: number, outer: number, inner: number, light: string, dark: string): void => {
      for (let i = 0; i < count; i++) {
        const a = ((i + offset) / count) * Math.PI * 2 - Math.PI / 2;
        for (const side of [-1, 1]) {
          const b = a + (side * Math.PI) / 8;
          g.beginPath();
          g.moveTo(c, c);
          g.lineTo(c + Math.cos(a) * outer, c + Math.sin(a) * outer);
          g.lineTo(c + Math.cos(b) * inner, c + Math.sin(b) * inner);
          g.closePath();
          g.fillStyle = side < 0 ? light : dark;
          g.fill();
          g.lineWidth = 2;
          g.strokeStyle = ink;
          g.stroke();
        }
      }
    };
    points(8, 0.5, 170, 40, '#ecd9ab', '#8a6a3c');
    points(4, 0.5, 222, 50, '#ecd9ab', '#2f6a68');
    points(4, 0, 300, 58, '#f3e3ba', '#a5321c');
    g.beginPath();
    g.arc(c, c, 15, 0, Math.PI * 2);
    g.fillStyle = '#e0ac3c';
    g.fill();
    g.stroke();
    g.fillStyle = ink;
    g.font = `68px ${MAP_FONT}, Georgia, serif`;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    ([['N', 0, -1], ['Ö', 1, 0], ['S', 0, 1], ['V', -1, 0]] as const).forEach(([letter, x, y]) =>
      g.fillText(letter, c + x * 338, c + y * 338 + 4),
    );
  });
