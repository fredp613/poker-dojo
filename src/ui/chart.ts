import type { RatingPoint } from '../app/stats';
import { h } from './dom';

const NS = 'http://www.w3.org/2000/svg';
const s = (tag: string, attrs: Record<string, string | number>) => {
  const e = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, String(v));
  return e;
};

/** One rating line per chart, with a crosshair that reads out the nearest game. */
export function ratingChart(points: RatingPoint[], start: number, label: string): HTMLElement {
  const W = 340, H = 150, L = 38, R = 14, T = 14, B = 12;
  const data = [{ at: 0, rating: start }, ...points];
  const lo = Math.floor((Math.min(...data.map((p) => p.rating)) - 20) / 50) * 50;
  const hi = Math.ceil((Math.max(...data.map((p) => p.rating)) + 20) / 50) * 50;
  const x = (i: number) => L + (i * (W - L - R)) / Math.max(1, data.length - 1);
  const y = (v: number) => T + ((hi - v) * (H - T - B)) / (hi - lo);
  const root = s('svg', { viewBox: `0 0 ${W} ${H}`, class: 'chart', role: 'img', 'aria-label': `${label}: ${data.at(-1)!.rating} after ${points.length} games` });
  const step = hi - lo > 200 ? 100 : 50;
  for (let v = lo; v <= hi; v += step) {
    root.append(s('line', { x1: L, x2: W - R, y1: y(v), y2: y(v), class: 'grid' }));
    const t = s('text', { x: L - 6, y: y(v) + 4, 'text-anchor': 'end', class: 'tick' });
    t.textContent = String(v);
    root.append(t);
  }
  root.append(s('polyline', { points: data.map((p, i) => `${x(i)},${y(p.rating)}`).join(' '), class: 'line' }));
  const last = data.length - 1;
  root.append(s('circle', { cx: x(last), cy: y(data[last]!.rating), r: 4.5, class: 'dot' }));
  const cross = s('line', { y1: T, y2: H - B, class: 'cross', visibility: 'hidden' });
  const mark = s('circle', { r: 4.5, class: 'dot', visibility: 'hidden' });
  root.append(cross, mark);
  const read = h('p', { class: 'chart-read' }, `Now ${data[last]!.rating}`);
  const move = (e: Event) => {
    const r = root.getBoundingClientRect();
    const px = (((e as PointerEvent).clientX - r.left) / r.width) * W;
    const i = Math.max(0, Math.min(last, Math.round(((px - L) / (W - L - R)) * last)));
    cross.setAttribute('x1', String(x(i)));
    cross.setAttribute('x2', String(x(i)));
    mark.setAttribute('cx', String(x(i)));
    mark.setAttribute('cy', String(y(data[i]!.rating)));
    cross.setAttribute('visibility', 'visible');
    mark.setAttribute('visibility', 'visible');
    read.textContent = i === 0 ? `Start: ${start}` : `Game ${i}, ${new Date(data[i]!.at).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}: ${data[i]!.rating}`;
  };
  root.addEventListener('pointermove', move);
  root.addEventListener('pointerdown', move);
  root.addEventListener('pointerleave', () => {
    cross.setAttribute('visibility', 'hidden');
    mark.setAttribute('visibility', 'hidden');
    read.textContent = `Now ${data[last]!.rating}`;
  });
  return h('figure', { class: 'chart-box' }, h('figcaption', null, label), root, read);
}
