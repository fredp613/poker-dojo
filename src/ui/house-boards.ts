import type { CrapsState } from '../core/casino/craps';
import * as craps from '../core/casino/craps';
import type { BacState } from '../core/casino/baccarat';
import * as bac from '../core/casino/baccarat';
import type { HouseState } from '../core/casino/play';
import * as rl from '../core/casino/roulette';
import { h } from './dom';

export interface Board {
  el: HTMLElement;
  paint(g: HouseState): void;
}
const short = (x: number) => (x >= 10000 ? `${Math.round(x / 1000)}k` : x >= 1000 ? `${Math.round(x / 100) / 10}k` : x % 1 ? x.toFixed(2).replace(/0$/, '') : String(x));
const usd = (x: number) => `$${x.toLocaleString('en-CA', { maximumFractionDigits: 2 })}`;

const NS = 'http://www.w3.org/2000/svg';
const s = (tag: string, a: Record<string, string | number>, ...kids: (Node | string)[]) => {
  const e = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(a)) e.setAttribute(k, String(v));
  e.append(...kids);
  return e;
};

/** The roulette layout. Press and slide: edges and corners are bets too, and nothing is placed until you let go. */
export function rouletteBoard(g0: rl.RouletteState, place: (spots: [string, number][]) => void): Board {
  const Z = 26, C = 28, R = 44, D = 34;
  const W = Z + 12 * C + 26;
  const H = R * 3 + D * 2;
  const wheel = g0.wheel;
  const zeros = wheel === 'triple' ? [37, 38, 0] : wheel === 'american' ? [37, 0] : [0];
  const svg = s('svg', { viewBox: `0 0 ${W} ${H}`, class: 'layout', role: 'group', 'aria-label': 'Roulette layout' }) as SVGSVGElement;
  const cells = new Map<string, SVGElement>();
  const centre = new Map<string, [number, number]>();
  const numberAt = (c: number, r: number) => c * 3 + (3 - r);
  let around = false;

  const cell = (spot: string, x: number, y: number, w: number, hh: number, cls: string, text: string, label = rl.spotName(spot)) => {
    const box = s('g', { class: `cell ${cls}`, role: 'button', tabindex: 0, 'aria-label': label, 'data-testid': `spot-${spot}` }, s('rect', { x: x + 0.75, y: y + 0.75, width: w - 1.5, height: hh - 1.5, rx: 3 }), s('text', { x: x + w / 2, y: y + hh / 2 + 1 }, text));
    box.addEventListener('keydown', (e) => {
      if ((e as KeyboardEvent).key === 'Enter' || (e as KeyboardEvent).key === ' ') {
        e.preventDefault();
        drop(spot);
      }
    });
    svg.append(box);
    cells.set(spot, box);
  };
  zeros.forEach((n, i) => cell(rl.inside(n), 0, (i * R * 3) / zeros.length, Z, (R * 3) / zeros.length, 'green', rl.pocketName(n)));
  for (let c = 0; c < 12; c++) for (let r = 0; r < 3; r++) {
    const n = numberAt(c, r);
    cell(rl.inside(n), Z + c * C, r * R, C, R, rl.colourOf(n), String(n));
  }
  ['c3', 'c2', 'c1'].forEach((k, r) => cell(k, Z + 12 * C, r * R, 26, R, 'side', '2:1'));
  [['d1', '1st 12'], ['d2', '2nd 12'], ['d3', '3rd 12']].forEach(([k, t], i) => cell(k!, Z + i * 4 * C, R * 3, 4 * C, D, 'side', t!));
  [['low', '1–18'], ['even', 'Even'], ['red', 'Red'], ['black', 'Black'], ['odd', 'Odd'], ['high', '19–36']].forEach(([k, t], i) => cell(k!, Z + i * 2 * C, R * 3 + D, 2 * C, D, k === 'red' || k === 'black' ? k : 'side', t!));

  const mid = (n: number): [number, number] => {
    if (n === 0 || n > 36) {
      const i = zeros.indexOf(n);
      return [Z / 2, ((i + 0.5) * R * 3) / zeros.length];
    }
    return [Z + (Math.floor((n - 1) / 3) + 0.5) * C, (2 - ((n - 1) % 3) + 0.5) * R];
  };
  /** Where the chip for a spot sits. */
  const at = (spot: string): [number, number] => {
    const known = centre.get(spot);
    if (known) return known;
    let p: [number, number];
    if (spot[0] !== 'n') {
      const b = cells.get(spot)!.firstElementChild!;
      p = [Number(b.getAttribute('x')) + Number(b.getAttribute('width')) / 2, Number(b.getAttribute('y')) + Number(b.getAttribute('height')) / 2];
    } else {
      const c = rl.cover(spot);
      const m = c.map(mid);
      p = [m.reduce((a, b) => a + b[0], 0) / m.length, m.reduce((a, b) => a + b[1], 0) / m.length];
      const zero = c.some((n) => n === 0 || n > 36);
      if (zero && c.length > 1) p = [Z, c.length > 3 ? R * 3 : c.filter((n) => n > 0 && n < 37).map(mid).reduce((a, b) => a + b[1], 0) / Math.max(1, c.filter((n) => n > 0 && n < 37).length)];
      else if (c.length === 3 || c.length === 6) p = [p[0], R * 3];
    }
    centre.set(spot, p);
    return p;
  };

  const find = (e: PointerEvent): string | null => {
    const b = svg.getBoundingClientRect();
    const x = ((e.clientX - b.left) / b.width) * W;
    const y = ((e.clientY - b.top) / b.height) * H;
    if (x < 0 || x > W || y < -14 || y > H) return null;
    if (y >= R * 3 + 6 || x > Z + 12 * C) {
      for (const [k, el] of cells) {
        const q = el.firstElementChild!;
        const [cx, cy, cw, ch] = ['x', 'y', 'width', 'height'].map((a) => Number(q.getAttribute(a))) as [number, number, number, number];
        if (x >= cx - 1 && x <= cx + cw + 1 && y >= cy - 1 && y <= cy + ch + 1) return k;
      }
      return null;
    }
    if (x < Z - 5) return rl.inside(zeros[Math.max(0, Math.min(zeros.length - 1, Math.floor((y / (R * 3)) * zeros.length)))]!);
    const c = Math.max(0, Math.min(11, Math.floor((x - Z) / C)));
    const r = Math.max(0, Math.min(2, Math.floor(y / R)));
    const n = numberAt(c, r);
    const single = rl.inside(n);
    if (around) return single;
    const fx = (x - Z) / C - c;
    const fy = y / R - r;
    const left = fx < 0.23, right = fx > 0.77 && c < 11, up = fy < 0.18, down = fy > 0.82;
    const base = c * 3 + 1;
    const street = [base, base + 1, base + 2];
    const side = left ? -1 : right ? 1 : 0;
    let set: number[] = [n];
    if ((up && r === 0) || (down && r === 2)) {
      if (side < 0 && c === 0) set = wheel === 'american' ? [0, 1, 2, 3, 37] : [0, 1, 2, 3];
      else set = side ? [...street, ...street.map((k) => k + 3 * side)] : street;
    } else {
      const v = up ? n + 1 : down ? n - 1 : 0;
      if (side < 0 && c === 0) set = v ? [0, Math.min(n, v), Math.max(n, v)] : wheel !== 'european' && wheel !== 'french' && n === 3 ? [3, 37] : [0, n];
      else if (side && v) set = [n, v, n + 3 * side, v + 3 * side];
      else if (side) set = [n, n + 3 * side];
      else if (v) set = [n, v];
    }
    const spot = rl.inside(...set);
    return rl.legalSpot(spot, wheel) ? spot : single;
  };

  const hint = h('p', { class: 'spot-hint', 'aria-live': 'polite' });
  const show = (spot: string | null) => {
    const on = new Set(spot ? (around && spot[0] === 'n' ? rl.neighbours(rl.cover(spot)[0]!, wheel) : rl.cover(spot)).map((n) => rl.inside(n)) : []);
    if (spot) on.add(spot);
    for (const [k, el] of cells) el.classList.toggle('lit', on.has(k));
    hint.textContent = spot ? (around && spot[0] === 'n' ? `${rl.spotName(spot)} and two neighbours each side` : `${rl.spotName(spot)}, pays ${rl.pays(spot)} to 1`) : '';
    hint.classList.toggle('on', !!spot);
  };
  const drop = (spot: string) => {
    if (around && spot[0] === 'n') place(rl.neighbours(rl.cover(spot)[0]!, wheel).map((n) => [rl.inside(n), 1]));
    else place([[spot, 1]]);
  };
  let held = false;
  svg.addEventListener('pointerdown', (e) => {
    held = true;
    svg.setPointerCapture(e.pointerId);
    show(find(e));
  });
  svg.addEventListener('pointermove', (e) => held && show(find(e)));
  svg.addEventListener('pointerup', (e) => {
    if (!held) return;
    held = false;
    const spot = find(e);
    show(null);
    if (spot) drop(spot);
  });
  svg.addEventListener('pointercancel', () => {
    held = false;
    show(null);
  });

  const chips = s('g', { class: 'chips', 'aria-hidden': 'true' });
  svg.append(chips);
  const past = h('div', { class: 'past', role: 'img' });
  const near = h('button', { class: 'chip-btn', 'aria-pressed': 'false', 'data-testid': 'neighbours', onclick: () => {
    around = !around;
    near.setAttribute('aria-pressed', String(around));
  } }, 'Number + 4');
  const track = g0.level === 3 ? h('div', { class: 'presets calls' }, Object.entries(rl.CALLS).map(([k, c]) => h('button', { class: 'chip-btn', 'data-testid': `call-${k}`, 'aria-label': c.name, onclick: () => place(c.chips) }, { voisins: 'Near zero', tiers: 'Thirds', orphelins: 'Orphans' }[k] ?? c.name)), near) : null;
  return {
    el: h('div', { class: 'board roulette' }, past, h('div', { class: 'layout-box' }, svg, hint), track),
    paint(x) {
      const g = x as rl.RouletteState;
      chips.replaceChildren();
      g.seats.slice(1).forEach((p, i) => {
        for (const spot of Object.keys(p.bets)) {
          const [cx, cy] = at(spot);
          chips.append(s('circle', { cx: cx + [-9, 9, -9, 9][i]!, cy: cy + [-11, -11, 11, 11][i]!, r: 3.4, class: `npc n${i + 1}` }));
        }
      });
      for (const [spot, v] of Object.entries(g.seats[0]!.bets)) {
        const [cx, cy] = at(spot);
        chips.append(s('g', { class: 'mine', 'data-spot': spot }, s('circle', { cx, cy, r: 10.5 }), s('circle', { cx, cy, r: 8.6, class: 'dash' }), s('text', { x: cx, y: cy + 0.8 }, short(v))));
      }
      past.setAttribute('aria-label', g.history.length ? `Last numbers, newest first: ${g.history.slice(0, 14).map(rl.pocketName).join(', ')}` : 'No spins yet');
      past.replaceChildren(...(g.history.length ? g.history.slice(0, 14).map((n) => h('span', { class: rl.colourOf(n) }, rl.pocketName(n))) : [h('small', null, 'Press a number. Slide to an edge or corner to cover more.')]));
    },
  };
}

/** A tappable box with your chip, and dots for the others' bets. */
function box(spot: string, name: string, pays: string, place: (spot: string) => void, cls = '') {
  const chip = h('span', { class: 'on-chip', hidden: true });
  const dots = h('span', { class: 'dots', 'aria-hidden': 'true' });
  const el = h('button', { class: `box ${cls}`, 'data-testid': `spot-${spot}`, onclick: () => place(spot) }, h('strong', null, name), pays ? h('small', null, pays) : null, chip, dots);
  return {
    el,
    set(x: number, who: number[], off: boolean) {
      chip.hidden = !x;
      chip.textContent = short(x);
      chip.setAttribute('aria-label', x ? `, you have ${usd(x)}` : '');
      el.classList.toggle('off', off);
      el.setAttribute('aria-disabled', String(off));
      dots.replaceChildren(...who.map((i) => h('i', { class: `npc n${i}` })));
    },
  };
}

export function crapsBoard(place: (spots: [string, number][]) => void): Board {
  const put = (k: string) => place([[k, 1]]);
  const pays: Record<string, string> = { p4: '9:5', p5: '7:5', p6: '7:6', p8: '7:6', p9: '7:5', p10: '9:5' };
  const points = craps.POINTS.map((p) => ({ p, b: box(`p${p}`, String(p), pays[`p${p}`]!, put, 'point') }));
  const rest = {
    come: box('come', 'Come', '1:1', put), dcome: box('dcome', 'Don’t come', '1:1', put), field: box('field', 'Field', '2 3 4 9 10 11 12', put, 'wide'),
    pass: box('pass', 'Pass line', '1:1', put, 'line'), odds: box('odds', 'Odds', 'true price', put, 'free'), dpass: box('dpass', 'Don’t pass', '1:1', put),
    h4: box('h4', 'Hard 4', '7:1', put, 'prop'), h6: box('h6', 'Hard 6', '9:1', put, 'prop'), h8: box('h8', 'Hard 8', '9:1', put, 'prop'), h10: box('h10', 'Hard 10', '7:1', put, 'prop'), any7: box('any7', 'Any 7', '4:1', put, 'prop'), craps: box('craps', 'Craps', '7:1', put, 'prop'), yo: box('yo', 'Eleven', '15:1', put, 'prop'),
  };
  const R = rest;
  return {
    el: h('div', { class: 'board craps' }, h('div', { class: 'row6' }, points.map((x) => x.b.el)), h('div', { class: 'row3' }, R.come.el, R.dcome.el, R.field.el), h('div', { class: 'row3 lines' }, R.pass.el, R.odds.el, R.dpass.el), h('div', { class: 'row7' }, R.h4.el, R.h6.el, R.h8.el, R.h10.el, R.any7.el, R.craps.el, R.yo.el)),
    paint(x) {
      const g = x as CrapsState;
      const mine = g.seats[0]!.bets;
      const who = (...ks: string[]) => g.seats.slice(1).filter((p) => ks.some((k) => p.bets[k])).map((p) => p.id);
      for (const { p, b } of points) {
        b.set((mine[`p${p}`] ?? 0) + (mine[`come${p}`] ?? 0) + (mine[`dcome${p}`] ?? 0), who(`p${p}`, `come${p}`, `dcome${p}`), false);
        b.el.classList.toggle('is-on', g.point === p);
        b.el.setAttribute('aria-label', `Place ${p}${g.point === p ? ', the point' : ''}${mine[`p${p}`] ? `, you have ${usd(mine[`p${p}`]!)}` : ''}${mine[`come${p}`] ? `, come bet ${usd(mine[`come${p}`]!)}` : ''}`);
      }
      const lay = !!mine.dpass && !mine.pass;
      for (const [k, b] of Object.entries(rest)) {
        const key = k === 'odds' && lay ? 'lay' : k;
        const why = craps.problem(g, 0, key, 1);
        b.set(mine[key] ?? 0, who(k === 'odds' ? 'odds' : k, k === 'odds' ? 'lay' : k), !!why && !/enough|limit|times/.test(why));
      }
      R.odds.el.querySelector('strong')!.textContent = lay ? 'Lay odds' : 'Odds';
    },
  };
}

export function baccaratBoard(g0: BacState, place: (spots: [string, number][]) => void): Board {
  const put = (k: string) => place([[k, 1]]);
  const comm = g0.rules.banker === 'five' ? '0.95:1' : '1:1, half on 6';
  const b = {
    ppair: box('ppair', 'Player pair', '11:1', put), tie: box('tie', 'Tie', `${g0.rules.tie}:1`, put, 'tie'), bpair: box('bpair', 'Banker pair', '11:1', put),
    player: box('player', 'Player', '1:1', put, 'big blue'), banker: box('banker', 'Banker', comm, put, 'big red'),
  };
  if (!g0.rules.pairs) b.ppair.el.hidden = b.bpair.el.hidden = true;
  const road = h('div', { class: 'road', role: 'img' });
  return {
    el: h('div', { class: 'board baccarat' }, road, h('div', { class: g0.rules.pairs ? 'row3' : 'row1' }, b.ppair.el, b.tie.el, b.bpair.el), h('div', { class: 'row2' }, b.player.el, b.banker.el)),
    paint(x) {
      const g = x as BacState;
      for (const k of bac.BAC_SPOTS) b[k].set(g.seats[0]!.bets[k] ?? 0, g.seats.slice(1).filter((p) => p.bets[k]).map((p) => p.id), false);
      const last = g.history.slice(0, 22);
      road.setAttribute('aria-label', last.length ? `Last hands, newest first: ${last.map((w) => bac.SPOT_NAME[w]).join(', ')}` : 'No hands yet');
      road.replaceChildren(...(last.length ? last.map((w) => h('i', { class: w }, w === 'player' ? 'P' : w === 'banker' ? 'B' : 'T')) : [h('small', null, 'The scoreboard fills up here. It tells you what happened, not what is next.')]));
    },
  };
}

export function blackjackBoard(place: (spots: [string, number][]) => void): Board {
  const b = box('main', 'Your bet', 'Tap to add the chip you picked', () => place([['main', 1]]), 'spot21');
  return { el: h('div', { class: 'board blackjack' }, b.el), paint: (g) => b.set(g.seats[0]!.bets.main ?? 0, [], false) };
}
