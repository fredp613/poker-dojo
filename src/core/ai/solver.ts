import type { Card } from '../cards';
import { type GameState, legal, type Legal } from '../engine';
import type { Rng } from '../rng';
import { bubbleFactor, payouts } from '../tournament';
import { complete, deadCards, drawBoard, liveDeck, readRange, sampler } from './ranges';
import { drawsLeft, hiValue, loValue, variantOf } from './shared';

/**
 * Real-time subgame solving with CFR+ (Tammelin 2014), the algorithm family behind
 * Cepheus, Libratus and Pluribus. For the decision in front of us we:
 *   1. read every opponent's range from their actions (ranges.ts),
 *   2. build a small betting tree for the current street,
 *   3. run CFR+ self-play between our whole range and theirs until neither side gains by deviating,
 *   4. read off the strategy and expected value for the hand we actually hold.
 * It is depth-limited: money that might go in on later streets is approximated by an
 * equity-realisation adjustment, not solved.
 */

export interface SolveOptions {
  heroHands?: number;
  foeHands?: number;
  runouts?: number;
  iterations?: number;
  narrow?: number;
  /** Random hands dealt per opponent before weighting. Too few and a tight range collapses to a handful of combos. */
  pool?: number;
}

export interface ActionValue {
  type: 'fold' | 'check' | 'call' | 'raise';
  to: number;
  /** Expected chips from here on, compared with folding now. */
  ev: number;
  /** How often the balanced strategy picks this. */
  freq: number;
  /** For bets and raises: how often they fold, and our share of the pot against hands that do not. */
  folds?: number;
  called?: number;
}

export interface Solution {
  actions: ActionValue[];
  /** Our share of the pot if it were checked down from here. */
  equity: number;
  win: number;
  tie: number;
  legal: Legal;
  bubble: number;
}

export interface Foes {
  /** Each entry is one plausible world: the hands we would have to beat. */
  worlds: Card[][][];
}

/** Sample the hands we are up against. Players yet to enter only count when they would play on. */
export function sampleFoes(view: GameState, me: number, rng: Rng, n: number, narrow: number, pool = 60): Foes {
  const foes = view.seats.filter((s) => s.id !== me && !s.folded && !s.out);
  const read = foes.map((s) => {
    const r = readRange(view, s.id, rng, Math.max(pool, n), { narrow });
    const inPot = view.street > 0 || s.allIn || view.log.some((e) => e.seat === s.id && (e.type === 'call' || e.type === 'raise'));
    return { r, next: sampler(r.weights, rng), inPot };
  });
  const worlds: Card[][][] = [];
  for (let i = 0; i < n; i++) {
    const picks = read.map((f) => {
      const k = f.next();
      return { hand: f.r.hands[k]!, pct: f.r.pct[k]!, inPot: f.inPot };
    });
    const stay = picks.filter((p) => p.inPot || p.pct > 0.76);
    if (stay.length === 0) stay.push(picks.reduce((a, b) => (b.pct > a.pct ? b : a)));
    worlds.push(stay.map((p) => p.hand));
  }
  return { worlds };
}

interface Node {
  who: 0 | 1;
  kids: { kind: 'node' | 'show' | 'fold'; node?: Node; foldBy?: 0 | 1; addH: number; addV: number; allIn: boolean }[];
  regret: Float64Array;
  strat: Float64Array;
  avg: Float64Array;
  n: number;
}

export function solve(view: GameState, me: number, rng: Rng, o: SolveOptions = {}): Solution {
  const v = variantOf(view);
  const L = legal(view);
  const H = o.heroHands ?? 24;
  const V = o.foeHands ?? 60;
  const narrow = o.narrow ?? 1;
  const seat = view.seats[me]!;
  const foes = sampleFoes(view, me, rng, V, narrow, o.pool ?? (v.omaha ? 110 : 260));
  const mine = readRange(view, me, rng, 60, { narrow, hideOwn: true });
  const pickMine = sampler(mine.weights, rng);
  const heroHands: Card[][] = [seat.hole.slice()];
  while (heroHands.length < H) heroHands.push(mine.hands[pickMine()]!);

  // --- Equity of every hand pairing over shared runouts -------------------------------
  const deck = liveDeck(v, deadCards(view));
  const settled = view.street === v.streets.length - 1 && view.phase === 'bet';
  const runs = settled ? 1 : (o.runouts ?? (v.omaha ? 24 : 60));
  const share = new Float64Array(H * V);
  let win = 0;
  let tie = 0;
  const hHi = new Float64Array(H);
  const hLo = new Float64Array(H);
  const own = drawsLeft(view, me);
  const foeDraws = v.family === 'draw' ? Math.min(...view.seats.filter((s) => s.id !== me && !s.folded && !s.out).map((s) => drawsLeft(view, s.id))) : 0;
  for (let r = 0; r < runs; r++) {
    const b = v.family === 'community' ? drawBoard(deck, rng, view.board) : view.board;
    for (let h = 0; h < H; h++) {
      const c = v.family === 'community' ? heroHands[h]! : complete(v, heroHands[h]!, deck, rng, own);
      hHi[h] = hiValue(v, c, b);
      hLo[h] = loValue(v, c, b);
    }
    for (let w = 0; w < V; w++) {
      const world = foes.worlds[w]!;
      let hi = -1, hiN = 0, lo = -1, loN = 0;
      for (const hand of world) {
        const c = v.family === 'community' ? hand : complete(v, hand, deck, rng, foeDraws);
        const x = hiValue(v, c, b);
        if (x > hi) (hi = x), (hiN = 1);
        else if (x === hi) hiN++;
        const y = loValue(v, c, b);
        if (y > lo) (lo = y), (loN = 1);
        else if (y === lo) loN++;
      }
      for (let h = 0; h < H; h++) {
        const x = hHi[h]!;
        const y = hLo[h]!;
        const hs = x > hi ? 1 : x === hi ? 1 / (hiN + 1) : 0;
        let sh = hs;
        if (y >= 0 || lo >= 0) sh = 0.5 * hs + 0.5 * (y > lo ? 1 : y === lo ? 1 / (loN + 1) : 0);
        share[h * V + w]! += sh / runs;
        if (h === 0) {
          if (sh === 1) win++;
          else if (sh > 0) tie++;
        }
      }
    }
  }
  const eq = new Float64Array(H);
  for (let h = 0; h < H; h++) {
    let t = 0;
    for (let w = 0; w < V; w++) t += share[h * V + w]!;
    eq[h] = t / V;
  }

  // --- Equity realisation when there are streets still to play ------------------------
  const streetsLeft = v.streets.length - 1 - view.street;
  const behind = view.seats.some((s) => s.id !== me && !s.folded && !s.out && !s.allIn && !s.acted);
  const lastToAct = v.family === 'stud' ? 0.5 : positionOf(view, me);
  const real = new Float64Array(H);
  for (let h = 0; h < H; h++) {
    let below = 0;
    for (let j = 0; j < H; j++) if (eq[j]! < eq[h]! || (eq[j] === eq[h] && j < h)) below++;
    const p = below / Math.max(1, H - 1);
    const k = streetsLeft / 3;
    real[h] = 1 + Math.min(1.2, k) * (0.6 * (p - 0.5) + 0.12 * (lastToAct - 0.6));
  }

  // --- Betting tree -------------------------------------------------------------------
  const pot0 = L.pot;
  const foeStack = Math.max(0, ...view.seats.filter((s) => s.id !== me && !s.folded && !s.out && !s.allIn).map((s) => s.stack + s.bet));
  const hStart = seat.bet;
  const vStart = Math.max(view.currentBet, hStart);
  const cap = v.structure === 'FL' ? 4 : 3;
  const bb = view.stakes.bb;
  const mk = (who: 0 | 1, n: number, kids: Node['kids']): Node => {
    const size = (who === 0 ? H : V) * n;
    return { who, kids, n, regret: new Float64Array(size), strat: new Float64Array(size), avg: new Float64Array(size) };
  };
  const heroMax = Math.min(seat.bet + seat.stack, Math.max(foeStack, view.currentBet));
  const sizes = (bet: number, mineIn: number, pot: number, max: number, root: boolean): number[] => {
    if (max <= bet) return [];
    if (v.structure === 'FL') return [Math.min(max, root ? L.maxTo : bet + (view.street >= 2 ? 2 * bb : bb))];
    const owe = bet - mineIn;
    const potTo = bet + pot + owe;
    const min = root ? Math.min(L.minTo, max) : Math.min(max, bet + Math.max(bb, owe));
    const top = v.structure === 'PL' ? Math.min(max, potTo) : max;
    const unit = view.grain ?? 1;
    const at = (f: number) => Math.max(min, Math.min(top, Math.round((bet + f * (pot + owe)) / unit) * unit));
    const out = root ? [at(0.5), at(1)] : [at(0.8)];
    // Shoving only enters the tree when it is a realistic size.
    if (top <= potTo * (root ? 2.2 : 1.6) || (view.street === 0 && top <= 14 * bb)) out.push(top);
    return [...new Set(out)].filter((x) => x > bet);
  };
  const rootTo: number[] = [];
  const build = (who: 0 | 1, hBet: number, vBet: number, raises: number, depth: number, canClose: boolean): Node => {
    const bet = Math.max(hBet, vBet);
    const inn = who === 0 ? hBet : vBet;
    const pot = pot0 + (hBet - hStart) + (vBet - vStart);
    const kids: Node['kids'] = [];
    const root = depth === 0;
    const adds = (h: number, w: number) => ({ addH: h - hStart, addV: w - vStart });
    if (bet > inn) kids.push({ kind: 'fold', foldBy: who, ...adds(hBet, vBet), allIn: false });
    if (root) for (const _ of kids) rootTo.push(0);
    // Check or call
    const callH = who === 0 ? Math.min(bet, seat.bet + seat.stack) : hBet;
    const callV = who === 1 ? bet : vBet;
    const allIn = callH >= heroMax && bet > 0;
    if (bet === inn && !canClose) kids.push({ kind: 'node', node: build(who === 0 ? 1 : 0, hBet, vBet, raises, depth + 1, true), ...adds(hBet, vBet), allIn: false });
    else kids.push({ kind: 'show', ...adds(callH, callV), allIn });
    if (root) rootTo.push(bet);
    const max = heroMax;
    const open = root ? L.canRaise : raises < cap && depth < 4;
    if (open) for (const to of sizes(bet, inn, pot, root ? Math.min(max, L.maxTo) : max, root)) {
      const nh = who === 0 ? to : hBet;
      const nv = who === 1 ? to : vBet;
      kids.push({ kind: 'node', node: build(who === 0 ? 1 : 0, nh, nv, raises + 1, depth + 1, true), ...adds(nh, nv), allIn: false });
      if (root) rootTo.push(to);
    }
    return mk(who, kids.length, kids);
  };
  const root = build(0, hStart, vStart, 0, 0, !behind || view.currentBet > hStart);

  // In a tournament, losing chips costs more prize money than winning them gains.
  let bubble = 1;
  if (view.mode === 'tournament') {
    const alive = view.seats.filter((s) => !s.out);
    const foe = view.seats.filter((s) => s.id !== me && !s.folded && !s.out).sort((a, b) => b.stack + b.total - a.stack - a.total)[0];
    if (alive.length > 2 && foe) bubble = bubbleFactor(view.seats.map((s) => (s.out ? 0 : s.stack + s.total)), me, foe.id, payouts(view.seats.length));
  }

  // --- CFR+ ---------------------------------------------------------------------------
  const strategy = (nd: Node, avg: boolean) => {
    const rows = nd.who === 0 ? H : V;
    const src = avg ? nd.avg : nd.regret;
    for (let i = 0; i < rows; i++) {
      let t = 0;
      for (let a = 0; a < nd.n; a++) t += src[i * nd.n + a]!;
      for (let a = 0; a < nd.n; a++) nd.strat[i * nd.n + a] = t > 0 ? src[i * nd.n + a]! / t : 1 / nd.n;
    }
  };
  let rootValues: Float64Array | null = null;
  const walk = (nd: Node, rh: Float64Array, rv: Float64Array, iter: number, final: boolean): [Float64Array, Float64Array] => {
    strategy(nd, final);
    const uh = new Float64Array(H);
    const uv = new Float64Array(V);
    const rows = nd.who === 0 ? H : V;
    const reach = nd.who === 0 ? rh : rv;
    const vals: Float64Array[] = [];
    for (let a = 0; a < nd.n; a++) {
      const nr = new Float64Array(rows);
      for (let i = 0; i < rows; i++) nr[i] = reach[i]! * nd.strat[i * nd.n + a]!;
      const h2 = nd.who === 0 ? nr : rh;
      const v2 = nd.who === 1 ? nr : rv;
      const k = nd.kids[a]!;
      let kh: Float64Array;
      let kv: Float64Array;
      if (k.kind === 'node') [kh, kv] = walk(k.node!, h2, v2, iter, final);
      else {
        kh = new Float64Array(H);
        kv = new Float64Array(V);
        // If we call all in for less, the part of their bet we cannot cover goes back to them.
        const uncovered = Math.max(0, vStart + k.addV - hStart - k.addH);
        const pot = pot0 + k.addH + k.addV - uncovered;
        for (let h = 0; h < H; h++) {
          const f = k.allIn ? 1 : real[h]!;
          const pay = h2[h]!;
          let acc = 0;
          for (let w = 0; w < V; w++) {
            let x: number;
            if (k.kind === 'fold') x = k.foldBy === 0 ? -k.addH : pot0 + k.addV;
            else x = Math.min(1, share[h * V + w]! * f) * pot - k.addH;
            kv[w]! += pay * (pot0 - x);
            acc += v2[w]! * (x < 0 && bubble > 1 && k.kind === 'show' ? x * bubble : x);
          }
          kh[h] = acc;
        }
      }
      vals.push(nd.who === 0 ? kh : kv);
      const other = nd.who === 0 ? kv : kh;
      const sum = nd.who === 0 ? uv : uh;
      for (let i = 0; i < other.length; i++) sum[i]! += other[i]!;
    }
    const mineU = nd.who === 0 ? uh : uv;
    for (let i = 0; i < rows; i++) {
      let u = 0;
      for (let a = 0; a < nd.n; a++) u += nd.strat[i * nd.n + a]! * vals[a]![i]!;
      mineU[i] = u;
      if (!final) for (let a = 0; a < nd.n; a++) {
        const j = i * nd.n + a;
        nd.regret[j] = Math.max(0, nd.regret[j]! + vals[a]![i]! - u);
        nd.avg[j]! += iter * reach[i]! * nd.strat[j]!;
      }
    }
    if (final && nd === root) rootValues = Float64Array.from(vals, (x) => x[0]!);
    return [uh, uv];
  };
  const r0 = new Float64Array(H).fill(1 / H);
  const r1 = new Float64Array(V).fill(1 / V);
  const iters = o.iterations ?? 120;
  for (let i = 1; i <= iters; i++) walk(root, r0, r1, i, false);
  walk(root, r0, r1, 0, true);

  /** Read off how the other side answers a bet, from the solved strategy. */
  const answer = (k: Node['kids'][number]): { folds?: number; called?: number } => {
    const nd = k.node;
    if (!nd || nd.kids[0]!.kind !== 'fold') return {};
    let out = 0;
    let stay = 0;
    let won = 0;
    for (let w = 0; w < V; w++) {
      const f = nd.strat[w * nd.n]!;
      out += f;
      stay += 1 - f;
      won += (1 - f) * share[w]!;
    }
    return { folds: out / V, called: stay > 0.01 * V ? won / stay : undefined };
  };
  const actions: ActionValue[] = root.kids.map((k, a) => ({
    ...answer(k),
    type: k.kind === 'fold' ? 'fold' : a === (root.kids[0]!.kind === 'fold' ? 1 : 0) ? (L.canCheck ? 'check' : 'call') : 'raise',
    to: rootTo[a]!,
    ev: rootValues![a]!,
    freq: root.strat[a]!,
  }));
  return { actions, equity: eq[0]!, win: win / (runs * V), tie: tie / (runs * V), legal: L, bubble };
}

/** 1 when last to act on later streets, 0 when first. */
export function positionOf(g: GameState, me: number): number {
  const n = g.seats.length;
  const order: number[] = [];
  for (let i = 1; i <= n; i++) {
    const s = g.seats[(g.button + i) % n]!;
    if (!s.folded && !s.out) order.push(s.id);
  }
  return order.length < 2 ? 1 : order.indexOf(me) / (order.length - 1);
}
