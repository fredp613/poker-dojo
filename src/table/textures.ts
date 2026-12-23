/** Canvas textures for the table. */
import type { Design } from './looks';

export function chipFace(base: string, spot: string, size = 96): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const x = c.getContext('2d')!;
  const r = size / 2;
  x.translate(r, r);
  x.fillStyle = 'rgba(11,7,20,.35)';
  x.beginPath();
  x.arc(0, size * 0.03, r * 0.94, 0, 7);
  x.fill();
  x.fillStyle = base;
  x.beginPath();
  x.arc(0, 0, r * 0.92, 0, 7);
  x.fill();
  x.strokeStyle = spot;
  x.lineWidth = r * 0.24;
  x.setLineDash([r * 0.32, r * 0.95 * ((2 * Math.PI * 0.8) / 6) - r * 0.32]);
  x.beginPath();
  x.arc(0, 0, r * 0.8, 0, Math.PI * 2);
  x.stroke();
  x.setLineDash([]);
  x.lineWidth = r * 0.05;
  x.beginPath();
  x.arc(0, 0, r * 0.55, 0, 7);
  x.stroke();
  x.strokeStyle = 'rgba(11,7,20,.35)';
  x.lineWidth = r * 0.04;
  x.beginPath();
  x.arc(0, 0, r * 0.92, 0, 7);
  x.stroke();
  return c;
}

const SUIT_PATHS = [
  'M50 8c-13 0-22 10-22 21 0 5 2 9 4 12-15-2-26 7-26 20 0 12 9 21 21 21 9 0 16-5 19-12-1 12-5 19-12 24h32c-7-5-11-12-12-24 3 7 10 12 19 12 12 0 21-9 21-21 0-13-11-22-26-20 2-3 4-7 4-12C72 18 63 8 50 8z',
  'M50 4 86 50 50 96 14 50z',
  'M50 92C24 70 6 54 6 33 6 18 17 8 30 8c9 0 16 5 20 13C54 13 61 8 70 8c13 0 24 10 24 25 0 21-18 37-44 59z',
  'M50 6C36 24 8 40 8 60c0 12 9 21 20 21 8 0 14-4 18-10-1 11-5 18-11 23h30c-6-5-10-12-11-23 4 6 10 10 18 10 11 0 20-9 20-21C92 40 64 24 50 6z',
];

/** Felt with a real weave: lit from above the dealer, with an optional woven pattern. */
export function feltTexture(w: number, h: number, d: Design): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const x = c.getContext('2d')!;
  const g = x.createRadialGradient(w / 2, h * 0.4, 0, w / 2, h * 0.44, Math.max(w, h) * 0.62);
  g.addColorStop(0, d.felt[0]);
  g.addColorStop(0.55, d.felt[1]);
  g.addColorStop(1, d.felt[2]);
  x.fillStyle = g;
  x.fillRect(0, 0, w, h);
  x.fillStyle = x.strokeStyle = 'rgba(0,0,0,.13)';
  if (d.pattern === 'suits') {
    const cell = w / 12;
    for (let j = 0; j < 14; j++) for (let i = 0; i < 13; i++) {
      x.save();
      x.translate((i + (j % 2) / 2) * cell - cell * 0.2, j * cell * 0.9);
      x.scale(cell / 260, cell / 260);
      x.fill(new Path2D(SUIT_PATHS[(i + j * 2) % 4]!));
      x.restore();
    }
  }
  if (d.pattern === 'lattice') {
    x.lineWidth = w / 260;
    const s = w / 14;
    for (let i = -16; i < 32; i++) {
      x.beginPath();
      x.moveTo(i * s, 0);
      x.lineTo(i * s + h, h);
      x.moveTo(i * s, 0);
      x.lineTo(i * s - h, h);
      x.stroke();
    }
  }
  if (d.pattern === 'fans') {
    x.lineWidth = w / 330;
    const s = w / 9;
    for (let j = -1; j < h / (s * 0.5) + 1; j++) for (let i = -1; i < 11; i++) for (const k of [1, 0.74, 0.48, 0.22]) {
      x.beginPath();
      x.arc((i + (j % 2 ? 0.5 : 0)) * s, j * s * 0.5 + s * 0.5, s * 0.5 * k, Math.PI, 0);
      x.stroke();
    }
  }
  if (d.pattern === 'rings') {
    const s = w / 5;
    ['rgba(247,187,51,.20)', 'rgba(60,25,8,.18)', 'rgba(253,240,213,.16)', 'rgba(60,25,8,.16)'].forEach((c2, k) => {
      x.fillStyle = c2;
      for (let j = 0; j < h / s + 1; j++) for (let i = 0; i < 6; i++) {
        x.beginPath();
        x.arc((i + (j % 2) / 2) * s, j * s, s * (0.48 - k * 0.12), 0, 7);
        x.fill();
      }
    });
  }
  if (d.pattern === 'pinstripe') {
    x.fillStyle = 'rgba(245,240,230,.10)';
    for (let i = 0; i < 40; i++) x.fillRect((i * w) / 40, 0, w / 420, h);
  }
  if (d.pattern === 'spray') {
    let q = 11;
    const rnd = () => (q = (q * 16807) % 2147483647) / 2147483647;
    for (const [cx, cy, c2] of [[0.2, 0.2, '255,134,183'], [0.82, 0.72, '102,226,229'], [0.75, 0.16, '185,240,115'], [0.18, 0.8, '255,151,99']] as const) for (let i = 0; i < 900; i++) {
      const a = rnd() * 7;
      const dist = rnd() ** 1.7 * w * 0.2;
      x.fillStyle = `rgba(${c2},${0.35 * (1 - dist / (w * 0.2))})`;
      x.beginPath();
      x.arc(cx * w + Math.cos(a) * dist, cy * h + Math.sin(a) * dist, 1 + rnd() * 3.5, 0, 7);
      x.fill();
    }
  }
  const img = x.getImageData(0, 0, w, h);
  let s = 7;
  for (let i = 0; i < img.data.length; i += 4) {
    s = (s * 16807) % 2147483647;
    const k = (s % 15) - 7;
    img.data[i]! += k;
    img.data[i + 1]! += k;
    img.data[i + 2]! += k;
  }
  x.putImageData(img, 0, 0);
  return c;
}
