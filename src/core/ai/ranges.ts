import type { Card } from '../cards';
import { newDeck } from '../cards';
import type { GameState, LogEntry } from '../engine';
import type { Rng } from '../rng';
import { hiValue, loValue, type Variant, variantOf } from './shared';
import { drawPolicy } from './draws';

/**
 * Hand reading. We deal an opponent many random hands that fit the visible cards, then use
 * Bayes' rule to weight each one by how likely a sensible player would have taken the actions
 * we actually saw with it.
 */
export interface Range {
  hands: Card[][];
  weights: number[];
  /** Strength percentile (0–1) of each hand at this moment, among random hands. */
  pct: number[];
}

/** Cards nobody else can hold, from the viewer's side of the table. */
export function deadCards(view: GameState): Uint8Array {
  const dead = new Uint8Array(52);
  for (const c of view.board) dead[c] = 1;
  for (const s of view.seats) for (const c of s.hole) if (c >= 0) dead[c] = 1;
  return dead;
}

export function liveDeck(v: Variant, dead: Uint8Array): Card[] {
  return newDeck(v.deck).filter((c) => !dead[c]);
}

const has = (a: Card[], c: Card) => {
  for (let i = 0; i < a.length; i++) if (a[i] === c) return true;
  return false;
};

function pick(deck: Card[], rng: Rng, avoid: Card[], avoid2?: Card[]): Card {
  for (let k = 0; k < 40; k++) {
    const c = deck[rng.int(deck.length)]!;
    if (!has(avoid, c) && !(avoid2 && has(avoid2, c))) return c;
  }
  return deck.find((c) => !has(avoid, c)) ?? deck[0]!;
}

export function drawBoard(deck: Card[], rng: Rng, board: Card[], to = 5): Card[] {
  const b = board.slice();
  while (b.length < to) b.push(pick(deck, rng, b));
  return b;
}

/** Play a hand out to its final cards with no more betting (stud and draw games). */
export function complete(v: Variant, hand: Card[], deck: Card[], rng: Rng, drawsLeft: number): Card[] {
  const h = hand.slice();
  if (v.family === 'stud') while (h.length < 7) h.push(pick(deck, rng, h));
  if (v.family === 'draw') for (let d = drawsLeft; d > 0; d--) {
    const p = drawPolicy(v, h, d);
    for (let i = 0; i < p.n; i++) h[p.order[i]!] = pick(deck, rng, h);
  }
  return h;
}

/** Expected percentile of each hand once the remaining cards are dealt. */
export function percentiles(v: Variant, hands: Card[][], board: Card[], deck: Card[], rng: Rng, runs: number, drawsLeft: number): number[] {
  const n = hands.length;
  const sum = new Float64Array(n);
  const cnt = new Float64Array(n);
  const val = new Float64Array(n);
  const idx: number[] = [];
  const settled = (v.family === 'community' && board.length === 5) || (v.family === 'stud' && hands[0]!.length === 7) || (v.family === 'draw' && drawsLeft === 0);
  const k = settled ? 1 : runs;
  for (let r = 0; r < k; r++) {
    idx.length = 0;
    const b = v.family === 'community' ? drawBoard(deck, rng, board) : board;
    for (let i = 0; i < n; i++) {
      const h = hands[i]!;
      if (v.family === 'community') {
        let clash = false;
        for (let j = board.length; j < 5; j++) if (has(h, b[j]!)) clash = true;
        if (clash) continue;
        val[i] = hiValue(v, h, b);
        // In split games a hand that can also win the low side is worth more.
        if (v.hiLo && loValue(v, h, b) > 0) val[i]! += 1 << 20;
      } else val[i] = hiValue(v, settled ? h : complete(v, h, deck, rng, drawsLeft), b);
      idx.push(i);
    }
    idx.sort((a, c) => val[a]! - val[c]!);
    for (let i = 0; i < idx.length; ) {
      let j = i;
      while (j < idx.length && val[idx[j]!] === val[idx[i]!]) j++;
      const p = (i + j) / 2 / idx.length;
      for (; i < j; i++) {
        sum[idx[i]!]! += p;
        cnt[idx[i]!]!++;
      }
    }
  }
  return Array.from(sum, (s, i) => (cnt[i] ? s / cnt[i]! : 0.5));
}

const sig = (x: number) => 1 / (1 + Math.exp(-x));

/** P(action | hand strength) for a reasonable player. The spread stays wide on purpose: people are messy. */
export function likelihood(e: LogEntry, pct: number, players: number): number {
  const crowd = Math.min(0.12, 0.03 * (players - 2));
  if (e.type === 'raise') {
    const size = Math.min(1.5, (e.amount - e.toCall) / Math.max(1, e.pot + e.toCall));
    const t = 0.62 + 0.13 * size + 0.08 * Math.min(3, e.raises) * (e.toCall > 0 ? 1 : 0) + crowd;
    const bluff = pct < 0.3 ? 0.06 : 0.03;
    return bluff + sig((pct - t) / 0.07);
  }
  if (e.type === 'call') {
    const odds = e.toCall / Math.max(1, e.pot + e.toCall);
    const t = 0.12 + 1.05 * odds + crowd;
    return 0.04 + sig((pct - t) / 0.08) * (1 - 0.55 * sig((pct - 0.93) / 0.03));
  }
  if (e.type === 'check') return 1 - 0.6 * sig((pct - 0.78) / 0.07);
  return 1;
}

const DRAWN = -1;

export function readRange(view: GameState, seat: number, rng: Rng, n: number, opts: { narrow?: number; runs?: number; hideOwn?: boolean } = {}): Range {
  const v = variantOf(view);
  const s = view.seats[seat]!;
  const dead = deadCards(view);
  // Reading our own range the way opponents see it: our hidden cards are live again.
  if (opts.hideOwn) s.hole.forEach((c, i) => {
    if (c >= 0 && !s.up[i]) dead[c] = 0;
  });
  const deck = liveDeck(v, dead);
  const narrow = opts.narrow ?? 1;
  const runs = opts.runs ?? (v.omaha ? 7 : v.family === 'community' ? 20 : 8);
  const log = view.log.filter((e) => e.seat === seat);
  const players = view.seats.filter((x) => !x.out).length;
  const shown = s.hole.map((c, i) => (s.up[i] ? c : DRAWN));
  const hands: Card[][] = [];
  for (let i = 0; i < n; i++) {
    const h: Card[] = [];
    const size = v.family === 'draw' ? 5 : shown.length;
    for (let k = 0; k < size; k++) h.push(v.family === 'stud' && shown[k]! >= 0 ? shown[k]! : pick(deck, rng, h));
    hands.push(h);
  }
  const weights = new Array<number>(n).fill(1);
  let drawsLeft = v.draws;
  let key = '';
  let pct: number[] = [];
  const now = (e?: LogEntry) => {
    const cards = e ? e.cards : shown.length;
    const board = view.board.slice(0, e ? e.board : view.board.length);
    const k = `${cards}/${board.length}/${drawsLeft}`;
    if (k !== key) {
      key = k;
      const cur = v.family === 'stud' ? hands.map((h) => studOrder(h, cards)) : hands;
      pct = percentiles(v, cur, board, deck, rng, runs, drawsLeft);
    }
    return pct;
  };
  for (const e of log) {
    if (e.type === 'draw') {
      hands.forEach((h, i) => {
        const p = drawPolicy(v, h, drawsLeft);
        weights[i]! *= Math.max(0.02, 0.2 ** Math.abs(p.n - e.drew!));
        for (let k = 0; k < e.drew!; k++) h[p.order[k]!] = pick(deck, rng, h);
      });
      drawsLeft--;
      key = '';
      continue;
    }
    const p = now(e);
    for (let i = 0; i < n; i++) weights[i]! *= likelihood(e, p[i]!, players) ** narrow;
  }
  // A player who has not drawn yet on this street still has that draw to come.
  const cur = now();
  const total = weights.reduce((a, b) => a + b, 0) || 1;
  return { hands, weights: weights.map((w) => w / total), pct: [...cur] };
}

/** Stud cards arrive down, down, up, up, up, up, down, so a prefix is the hand at that street. */
const studOrder = (h: Card[], n: number) => h.slice(0, n);

/** Draw indexes in proportion to weight. */
export function sampler(weights: number[], rng: Rng): () => number {
  const cum: number[] = [];
  let t = 0;
  for (const w of weights) cum.push((t += w));
  return () => {
    const x = rng.next() * t;
    let lo = 0;
    let hi = cum.length - 1;
    while (lo < hi) {
      const m = (lo + hi) >> 1;
      if (cum[m]! < x) lo = m + 1;
      else hi = m;
    }
    return lo;
  };
}
