import type { Card } from '../cards';
import { type Action, type GameState, legal } from '../engine';
import { FLAT, type Tone } from '../mind';
import type { Rng } from '../rng';
import { complete, deadCards, liveDeck } from './ranges';
import { drawPolicy } from './draws';
import { sampleFoes, solve, type SolveOptions } from './solver';
import { drawsLeft, hiValue, variantOf } from './shared';

export interface Difficulty {
  level: number;
  name: string;
  rating: number;
  blurb: string;
  how: string;
}

/** Ordering is verified by simulation (npm run calibrate); ratings are nominal anchors for the Elo pool. */
export const DIFFICULTIES: Difficulty[] = [
  { level: 1, name: 'Home game', rating: 800, blurb: 'Calls too much, rarely raises.', how: 'Rough guess at hand strength with heavy misjudgement.' },
  { level: 2, name: 'Friday regular', rating: 1100, blurb: 'Knows good hands, misses odds.', how: 'Monte Carlo equity against random hands, noisy decisions.' },
  { level: 3, name: 'Card room', rating: 1400, blurb: 'Plays solid pot odds.', how: 'Monte Carlo equity against ranges read from the betting.' },
  { level: 4, name: 'Circuit pro', rating: 1700, blurb: 'Reads hands and balances bets.', how: 'CFR+ solving with a light budget and occasional slips.' },
  { level: 5, name: 'Final table', rating: 2000, blurb: 'Solves each spot as it comes.', how: 'CFR+ solving with range reading and prize-money pressure.' },
];

export type Style = 'steady' | 'tight' | 'loose' | 'fierce';
const STYLE: Record<Style, { enter: number; push: number }> = {
  steady: { enter: 0, push: 0 },
  tight: { enter: 0.05, push: -0.02 },
  loose: { enter: -0.05, push: 0 },
  fierce: { enter: -0.02, push: 0.07 },
};

const BUDGET: Record<number, SolveOptions> = {
  4: { heroHands: 14, foeHands: 40, iterations: 45, narrow: 0.8 },
  5: { heroHands: 22, foeHands: 70, iterations: 110, narrow: 1 },
};

/**
 * Decide for the player to act. `view` must come from viewFor(): it holds no hidden cards.
 * `tone` is how the player feels; FLAT gives their normal game.
 */
export function decide(view: GameState, rng: Rng, tone: Tone = FLAT): Action {
  const me = view.toAct;
  const seat = view.seats[me]!;
  const level = seat.bot?.level ?? 3;
  const base = STYLE[(seat.bot?.style as Style) ?? 'steady'] ?? STYLE.steady;
  const style = { enter: base.enter + tone.enter, push: base.push + tone.push, noise: tone.noise };
  if (view.phase === 'draw') return { type: 'draw', discard: chooseDiscard(view, me, level, rng) };
  const L = legal(view);
  if (level >= 4) {
    const s = solve(view, me, rng, BUDGET[level]);
    // Feelings bend the solved values a little: an angry player overrates raising, a worried one overrates folding.
    if (tone !== FLAT) for (const a of s.actions) a.ev += (a.type === 'raise' ? tone.push : a.type === 'fold' && !L.canCheck ? tone.enter : 0) * 0.35 * L.pot;
    const top = Math.max(...s.actions.map((a) => a.ev));
    // Purify: drop rare lines and any that clearly lose chips, then mix what is left.
    const slack = 0.03 * L.pot + 0.1 * view.stakes.bb;
    const pool = s.actions.filter((a) => a.freq > 0.08 && a.ev >= top - slack);
    let act = s.actions.find((a) => a.ev === top)!;
    if (pool.length) {
      let x = rng.next() * pool.reduce((t, a) => t + a.freq, 0);
      act = pool.find((a) => (x -= a.freq) <= 0) ?? pool[0]!;
    }
    // A random move costs strong players far more than a misread, so mood adds only a few of them.
    const slip = (level === 4 ? 0.06 : 0) + tone.noise * 0.2;
    if (slip > 0 && rng.next() < slip) act = s.actions[rng.int(s.actions.length)]!;
    if (act.type === 'fold' && L.canCheck) return { type: 'check' };
    return act.type === 'raise' ? { type: 'raise', to: act.to } : { type: act.type };
  }
  return simple(view, me, level, style, rng);
}

/** Levels 1–3: estimate equity, compare with pot odds, add human-sized error. */
function simple(view: GameState, me: number, level: number, style: { enter: number; push: number; noise: number }, rng: Rng): Action {
  const L = legal(view);
  const v = variantOf(view);
  const foes = view.seats.filter((s) => s.id !== me && !s.folded && !s.out).length;
  const noise = [0, 0.16, 0.09, 0.05][level]! + style.noise;
  const eq = estimateEquity(view, me, rng, level >= 3 ? 1 : 0, level >= 3 ? 60 : 30) + noise * rng.gauss();
  const fair = 1 / (foes + 1);
  const odds = L.toCall / (L.pot + L.toCall);
  const later = v.streets.length - 1 - view.street;
  // Marginal hands realise less than their raw share when more betting is coming.
  const need = odds + (level === 1 ? -0.09 : 0.03 + 0.012 * later) + style.enter;
  const raiseAt = Math.max(fair * (level === 1 ? 2.1 : 1.45), odds + (level === 1 ? 0.36 : 0.16)) - style.push;
  const strong = eq > raiseAt || (level === 3 && L.canCheck && eq < fair * 0.55 && rng.next() < 0.14);
  if (L.canRaise && strong && rng.next() < (level === 1 ? 0.35 : 0.85)) {
    const frac = level === 1 ? 0.4 + rng.next() * 0.8 : eq > 0.75 ? 0.8 : 0.6;
    let to = Math.round(view.currentBet + frac * (L.pot + L.toCall));
    // Short stacks should not raise and then fold: put it all in.
    if (level >= 3 && to > 0.45 * (seatAll(view, me)) && eq > odds + 0.12) to = L.maxTo;
    return { type: 'raise', to: Math.max(L.minTo, Math.min(L.maxTo, to)) };
  }
  if (L.canCheck) return { type: 'check' };
  return eq >= need ? { type: 'call' } : { type: 'fold' };
}

const seatAll = (g: GameState, i: number) => g.seats[i]!.bet + g.seats[i]!.stack;

export function estimateEquity(view: GameState, me: number, rng: Rng, narrow: number, worlds: number): number {
  const v = variantOf(view);
  const f = sampleFoes(view, me, rng, worlds, narrow);
  const deck = liveDeck(v, deadCards(view));
  return shareAgainst(view, me, view.seats[me]!.hole, f.worlds, deck, rng, v.omaha ? 3 : 6);
}

function shareAgainst(view: GameState, me: number, hand: Card[], worlds: Card[][][], deck: Card[], rng: Rng, reps: number): number {
  const v = variantOf(view);
  const own = drawsLeft(view, me);
  let t = 0;
  let n = 0;
  for (const w of worlds) for (let r = 0; r < reps; r++) {
    const b = view.board.slice();
    if (v.family === 'community') while (b.length < 5) {
      const c = deck[rng.int(deck.length)]!;
      if (!b.includes(c) && !w.some((h) => h.includes(c))) b.push(c);
    }
    const x = hiValue(v, complete(v, hand, deck, rng, own), b);
    let best = -1;
    let ties = 0;
    for (const h of w) {
      const y = hiValue(v, complete(v, h, deck, rng, own), b);
      if (y > best) (best = y), (ties = 1);
      else if (y === best) ties++;
    }
    t += x > best ? 1 : x === best ? 1 / (ties + 1) : 0;
    n++;
  }
  return t / n;
}

export interface DiscardChoice {
  discard: number[];
  equity: number;
}

/** Try every sensible set of discards against the opponents' ranges and rank them. */
export function rankDiscards(view: GameState, me: number, rng: Rng, worlds = 60, reps = 4): DiscardChoice[] {
  const v = variantOf(view);
  const hole = view.seats[me]!.hole;
  const f = sampleFoes(view, me, rng, worlds, 0.8);
  const deck = liveDeck(v, deadCards(view));
  const left = drawsLeft(view, me);
  const out: DiscardChoice[] = [];
  for (let m = 0; m < 32; m++) {
    const discard = [0, 1, 2, 3, 4].filter((i) => m & (1 << i));
    let t = 0;
    for (let r = 0; r < reps; r++) for (const w of f.worlds) {
      const h = hole.slice();
      const used = new Set<Card>(hole);
      for (const i of discard) {
        let c = deck[rng.int(deck.length)]!;
        while (used.has(c)) c = deck[rng.int(deck.length)]!;
        used.add(c);
        h[i] = c;
      }
      const x = hiValue(v, complete(v, h, deck, rng, left - 1), []);
      let best = -1;
      for (const o of w) best = Math.max(best, hiValue(v, complete(v, o, deck, rng, left), []));
      t += x > best ? 1 : x === best ? 0.5 : 0;
    }
    out.push({ discard, equity: t / (reps * f.worlds.length) });
  }
  return out.sort((a, b) => b.equity - a.equity);
}

export function chooseDiscard(view: GameState, me: number, level: number, rng: Rng): number[] {
  const v = variantOf(view);
  const hole = view.seats[me]!.hole;
  if (level >= 4) return rankDiscards(view, me, rng, level === 5 ? 60 : 30, 3)[0]!.discard;
  const p = drawPolicy(v, hole, drawsLeft(view, me));
  let n = p.n;
  if (level === 1 && rng.next() < 0.35) n = Math.max(0, Math.min(4, n + (rng.next() < 0.5 ? 1 : -1)));
  return p.order.slice(0, n);
}
