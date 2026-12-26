import { locale } from '../i18n';
import type { RatingPoint } from '../app/stats';
import { h } from './dom';

const NS = 'http://www.w3.org/2000/svg';
const s = (tag: string, attrs: Record<string, string | number>) => {
  const e = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, String(v));
  return e;
};

export interface LineChart {
  label: string;
  values: number[];
  /** Text for the point under the finger. */
  read(i: number): string;
  now: string;
  /** Points worth noticing, such as hands with a big mistake. */
  marks?: number[];
  pad?: number;
}

/** One line per chart, with a crosshair that reads out the nearest point. */
export function lineChart(c: LineChart): HTMLElement {
  const W = 340, H = 150, L = 42, R = 14, T = 14, B = 12;
  const data = c.values;
  const min = Math.min(...data);
  const max = Math.max(...data);
  const raw = Math.max(1, (max - min + 2 * (c.pad ?? 0)) / 3);
  const mag = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 5, 10].map((k) => k * mag).find((k) => k >= raw)!;
  const lo = Math.floor((min - (c.pad ?? 0)) / step) * step;
  const hi = Math.max(lo + step, Math.ceil((max + (c.pad ?? 0)) / step) * step);
  const x = (i: number) => L + (i * (W - L - R)) / Math.max(1, data.length - 1);
  const y = (v: number) => T + ((hi - v) * (H - T - B)) / (hi - lo);
  const root = s('svg', { viewBox: `0 0 ${W} ${H}`, class: 'chart', role: 'img', 'aria-label': `${c.label}. ${c.now}` });
  for (let v = lo; v <= hi + step / 2; v += step) {
    root.append(s('line', { x1: L, x2: W - R, y1: y(v), y2: y(v), class: 'grid' }));
    const t = s('text', { x: L - 6, y: y(v) + 4, 'text-anchor': 'end', class: 'tick' });
    t.textContent = v.toLocaleString('en-CA');
    root.append(t);
  }
  root.append(s('polyline', { points: data.map((p, i) => `${x(i)},${y(p)}`).join(' '), class: 'line' }));
  for (const i of c.marks ?? []) root.append(s('circle', { cx: x(i), cy: y(data[i]!), r: 4.5, class: 'dot bad' }));
  const last = data.length - 1;
  root.append(s('circle', { cx: x(last), cy: y(data[last]!), r: 4.5, class: 'dot' }));
  const cross = s('line', { y1: T, y2: H - B, class: 'cross', visibility: 'hidden' });
  const mark = s('circle', { r: 4.5, class: 'dot', visibility: 'hidden' });
  root.append(cross, mark);
  const read = h('p', { class: 'chart-read' }, c.now);
  const move = (e: Event) => {
    const r = root.getBoundingClientRect();
    const px = (((e as PointerEvent).clientX - r.left) / r.width) * W;
    const i = Math.max(0, Math.min(last, Math.round(((px - L) / (W - L - R)) * last)));
    cross.setAttribute('x1', String(x(i)));
    cross.setAttribute('x2', String(x(i)));
    mark.setAttribute('cx', String(x(i)));
    mark.setAttribute('cy', String(y(data[i]!)));
    for (const m of [cross, mark]) m.setAttribute('visibility', 'visible');
    read.textContent = c.read(i);
  };
  root.addEventListener('pointermove', move);
  root.addEventListener('pointerdown', move);
  root.addEventListener('pointerleave', () => {
    for (const m of [cross, mark]) m.setAttribute('visibility', 'hidden');
    read.textContent = c.now;
  });
  return h('figure', { class: 'chart-box' }, h('figcaption', null, c.label), root, read);
}

export function ratingChart(points: RatingPoint[], start: number, label: string): HTMLElement {
  return lineChart({
    label, values: [start, ...points.map((p) => p.rating)], now: `Now ${points.at(-1)?.rating ?? start}`, pad: 15,
    read: (i) => (i === 0 ? `Start: ${start}` : `Game ${i}, ${new Date(points[i - 1]!.at).toLocaleDateString(locale(), { month: 'short', day: 'numeric' })}: ${points[i - 1]!.rating}`),
  });
}
