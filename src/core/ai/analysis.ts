import { type Card, cardToString } from '../cards';
import { type Action, type GameState, legal } from '../engine';
import { categoryOf, CATEGORY_NAMES, evalHigh, evalOmaha } from '../eval';
import type { Rng } from '../rng';
import { describeHand, VARIANTS } from '../variants';
import { rankDiscards, type DiscardChoice } from './bot';
import { complete, deadCards, drawBoard, liveDeck, readRange } from './ranges';
import { positionOf, sampleFoes, solve, type Solution } from './solver';
import { hiValue, loValue, variantOf } from './shared';

export interface Odds {
  win: number;
  tie: number;
  lose: number;
  /** Average share of the pot. */
  equity: number;
  /** Pot odds: the share needed to break even on a call. */
  need: number;
  /** Chance of finishing with each hand category; empty for lowball games. */
  finish: number[];
  /** Next cards that improve us from behind to ahead. */
  outs: Card[];
  made: string;
}

/** Live percentages for the player's own hand. Uses only what the player can see. */
export function odds(view: GameState, me: number, rng: Rng, read: boolean): Odds {
  const v = variantOf(view);
  const L = view.phase === 'bet' && view.toAct === me ? legal(view) : null;
  const hole = view.seats[me]!.hole;
  const deck = liveDeck(v, deadCards(view));
  const f = sampleFoes(view, me, rng, v.omaha ? 90 : 220, read ? 1 : 0);
  const finish = new Array<number>(9).fill(0);
  const reps = v.omaha ? 3 : 6;
  let win = 0, tie = 0, eq = 0, n = 0;
  const own = v.family === 'draw' ? v.draws - view.log.filter((e) => e.seat === me && e.type === 'draw').length : 0;
  for (const w of f.worlds) for (let r = 0; r < reps; r++) {
    const flat = w.flat();
    let b = v.family === 'community' ? drawBoard(deck, rng, view.board) : view.board;
    for (let t = 0; t < 8 && b.slice(view.board.length).some((c) => flat.includes(c)); t++) b = drawBoard(deck, rng, view.board);
    const h = v.family === 'community' ? hole : complete(v, hole, deck, rng, own);
    const hi = hiValue(v, h, b);
    const lo = loValue(v, h, b);
    let bh = -1, nh = 0, bl = -1, nl = 0;
    for (const o of w) {
      const c = v.family === 'community' ? o : complete(v, o, deck, rng, own);
      const x = hiValue(v, c, b);
      if (x > bh) (bh = x), (nh = 1);
      else if (x === bh) nh++;
      const y = loValue(v, c, b);
      if (y > bl) (bl = y), (nl = 1);
      else if (y === bl) nl++;
    }
    const hs = hi > bh ? 1 : hi === bh ? 1 / (nh + 1) : 0;
    const s = lo >= 0 || bl >= 0 ? 0.5 * hs + 0.5 * (lo > bl ? 1 : lo === bl ? 1 / (nl + 1) : 0) : hs;
    eq += s;
    if (s === 1) win++;
    else if (s > 0) tie++;
    if (v.rank === 'high' || v.rank === 'short') finish[categoryOf(hi, v.rank === 'short')]!++;
    n++;
  }
  return {
    win: win / n, tie: tie / n, lose: 1 - (win + tie) / n, equity: eq / n,
    need: L && L.toCall > 0 ? L.toCall / (L.pot + L.toCall) : 0,
    finish: v.rank === 'high' || v.rank === 'short' ? finish.map((x) => x / n) : [],
    outs: findOuts(view, hole, f.worlds, deck),
    made: describeHand(v, hole, view.board),
  };
}

function findOuts(view: GameState, hole: Card[], worlds: Card[][][], deck: Card[]): Card[] {
  const v = variantOf(view);
  if (v.family !== 'community' || v.hiLo || view.board.length < 3 || view.board.length > 4) return [];
  const ahead = (b: Card[], next = -1) => {
    const x = hiValue(v, hole, b);
    let t = 0;
    let n = 0;
    for (const w of worlds) {
      if (next >= 0 && w.some((h) => h.includes(next))) continue;
      n++;
      if (w.every((h) => hiValue(v, h, b) < x)) t++;
    }
    return n ? t / n : 0;
  };
  const now = ahead(view.board);
  if (now > 0.5) return [];
  const cat = (b: Card[]) => (v.omaha ? evalOmaha(hole, b, false) : evalHigh([...hole, ...b], hole.length + b.length, v.rank === 'short')) >> 20;
  const base = cat(view.board);
  return deck.filter((c) => {
    const b = [...view.board, c];
    return cat(b) > base && ahead(b, c) > 0.6;
  });
}

export type Grade = 'best' | 'good' | 'inaccuracy' | 'mistake' | 'blunder';
export const GRADES: Record<Grade, { label: string; max: number }> = {
  best: { label: 'Best', max: 0.02 },
  good: { label: 'Good', max: 0.06 },
  inaccuracy: { label: 'Inaccuracy', max: 0.14 },
  mistake: { label: 'Mistake', max: 0.3 },
  blunder: { label: 'Blunder', max: Infinity },
};

export interface Line {
  label: string;
  action: Action;
  ev: number;
  freq: number;
  folds?: number;
  called?: number;
}

/** What one opponent probably holds, judged only by what they have shown and done. */
export interface FoeRead {
  name: string;
  /** Their play fits roughly this top slice of all hands: 0.2 means the best fifth. */
  top: number;
  /** Chance they are ahead right now. Missing before there is a hand to compare. */
  ahead?: number;
  likely: { name: string; p: number }[];
  did: string;
}

export interface Facts {
  toCall: number;
  pot: number;
  stack: number;
  /** Chips left to play for, as a multiple of the pot. */
  spr: number;
  players: number;
  /** Opponents who still act after us this round. */
  behind: number;
  lastToAct: boolean;
  streetsLeft: number;
  outs: number;
  /** Chance that the next card is one of the outs. */
  hit: number;
  foes: FoeRead[];
}

export interface Analysis {
  kind: 'bet' | 'draw';
  lines: Line[];
  best: number;
  equity: number;
  need: number;
  pot: number;
  bubble: number;
  street: string;
  hole: string;
  board: string;
  made: string;
  facts: Facts;
}

const pctOfPot = (to: number, view: GameState, s: Solution) => (to - view.currentBet) / Math.max(1, s.legal.pot + s.legal.toCall);

export function gatherFacts(view: GameState, me: number, rng: Rng): Facts {
  const v = variantOf(view);
  const L = legal(view);
  const seat = view.seats[me]!;
  const rivals = view.seats.filter((s) => s.id !== me && !s.folded && !s.out);
  const comparable = v.family === 'community' ? view.board.length >= 3 : v.family === 'draw' || seat.hole.length >= 5;
  const named = v.rank === 'high' || v.rank === 'short';
  const mine = comparable ? hiValue(v, seat.hole, view.board) : 0;
  const deck = liveDeck(v, deadCards(view));
  const foes = rivals.map((s): FoeRead => {
    const r = readRange(view, s.id, rng, v.omaha ? 110 : 240);
    const mean = r.weights.reduce((a, w, i) => a + w * r.pct[i]!, 0);
    const kinds = new Map<number, number>();
    let ahead = 0;
    if (comparable) r.hands.forEach((h, i) => {
      const x = hiValue(v, h, view.board);
      if (x > mine) ahead += r.weights[i]!;
      if (named) {
        const c = categoryOf(x, v.rank === 'short');
        kinds.set(c, (kinds.get(c) ?? 0) + r.weights[i]!);
      }
    });
    const acts = view.log.filter((e) => e.seat === s.id && e.type !== 'fold');
    const raises = acts.filter((e) => e.type === 'raise').length;
    const calls = acts.filter((e) => e.type === 'call').length;
    const now = acts.filter((e) => e.street === view.street).at(-1)?.type;
    return {
      name: s.name, top: Math.max(0.03, Math.min(1, 2 * (1 - mean))), ahead: comparable ? ahead : undefined,
      likely: [...kinds].sort((a, b) => b[1] - a[1]).slice(0, 3).filter(([, p]) => p > 0.1).map(([c, p]) => ({ name: CATEGORY_NAMES[c]!.toLowerCase(), p })),
      did: raises > 1 ? `has bet or raised ${raises} times` : now === 'raise' ? (calls ? 'called earlier and is now betting' : 'is showing strength') : raises ? 'raised earlier but has slowed down' : calls ? 'has only called' : now === 'check' ? 'checked' : 'has not acted yet',
    };
  });
  const outs = comparable && v.family === 'community' ? findOuts(view, seat.hole, sampleFoes(view, me, rng, v.omaha ? 60 : 120, 1).worlds, deck).length : 0;
  const deep = Math.min(seat.stack, Math.max(0, ...rivals.map((s) => s.stack + s.bet)));
  return {
    toCall: L.toCall, pot: L.pot, stack: seat.stack, spr: deep / Math.max(1, L.pot), players: rivals.length,
    behind: rivals.filter((s) => !s.allIn && !s.acted).length, lastToAct: v.family !== 'stud' && positionOf(view, me) === 1,
    streetsLeft: v.streets.length - 1 - view.street, outs, hit: outs / Math.max(1, deck.length), foes,
  };
}

export function analyse(view: GameState, me: number, rng: Rng, effort = 1): Analysis {
  const v = variantOf(view);
  const hole = view.seats[me]!.hole;
  const common = { street: v.streets[view.street]!, hole: hole.map(cardToString).join(' '), board: view.board.map(cardToString).join(' '), made: describeHand(v, hole, view.board), pot: legal(view).pot, facts: gatherFacts(view, me, rng) };
  if (view.phase === 'draw') {
    const r = rankDiscards(view, me, rng, Math.round(80 * effort), 5);
    return {
      ...common, kind: 'draw', need: 0, bubble: 1, equity: r[0]!.equity, best: 0,
      // Discards are valued as pot share, so convert to chips to grade them like bets.
      lines: r.map((x) => ({ label: discardLabel(hole, x), action: { type: 'draw' as const, discard: x.discard }, ev: x.equity * common.pot, freq: x === r[0] ? 1 : 0 })),
    };
  }
  const s = solve(view, me, rng, { heroHands: 24, foeHands: Math.round(110 * effort), iterations: Math.round(140 * effort), runouts: v.omaha ? 30 : 80 });
  const fixed = s.legal.fixed;
  const lines = s.actions.map((a) => {
    let label = a.type === 'fold' ? 'Fold' : a.type === 'check' ? 'Check' : a.type === 'call' ? `Call ${s.legal.toCall}` : '';
    if (a.type === 'raise') {
      const verb = view.currentBet === 0 ? 'Bet' : 'Raise to';
      const f = pctOfPot(a.to, view, s);
      label = a.to >= s.legal.maxTo && !fixed && VARIANTS[view.variant].structure === 'NL' ? `All in (${a.to})` : fixed ? `${verb} ${a.to}` : `${verb} ${a.to} (${Math.round(f * 100)}% pot)`;
    }
    return { label, action: { type: a.type, ...(a.type === 'raise' ? { to: a.to } : {}) } as Action, ev: a.ev, freq: a.freq, folds: a.folds, called: a.called };
  });
  const best = lines.reduce((b, l, i) => (l.ev > lines[b]!.ev ? i : b), 0);
  return { ...common, kind: 'bet', lines, best, equity: s.equity, need: s.legal.toCall > 0 ? s.legal.toCall / (s.legal.pot + s.legal.toCall) : 0, bubble: s.bubble };
}

function discardLabel(hole: Card[], x: DiscardChoice): string {
  return x.discard.length ? `Throw ${x.discard.map((i) => cardToString(hole[i]!)).join(' ')}` : 'Stand pat';
}

export interface Judgement {
  grade: Grade;
  /** Estimated chips given up compared with the best line. */
  loss: number;
  /** 0–100. */
  accuracy: number;
  chosen: number;
}

/** Match what the player did to the nearest analysed line and grade the difference. */
export function judge(a: Analysis, did: Action): Judgement {
  let chosen = 0;
  if (did.type === 'draw') {
    const key = [...(did.discard ?? [])].sort().join();
    chosen = Math.max(0, a.lines.findIndex((l) => [...(l.action.discard ?? [])].sort().join() === key));
  } else if (did.type === 'raise') {
    let gap = Infinity;
    a.lines.forEach((l, i) => {
      const d = l.action.type === 'raise' ? Math.abs(l.action.to! - did.to!) : Infinity;
      if (d < gap) (gap = d), (chosen = i);
    });
  } else chosen = Math.max(0, a.lines.findIndex((l) => l.action.type === did.type));
  const top = a.lines[a.best]!.ev;
  const loss = Math.max(0, top - a.lines[chosen]!.ev);
  let frac = loss / Math.max(1, a.pot);
  // A line the balanced strategy plays often is not an error, whatever the sampling noise says.
  if (a.kind === 'bet' && a.lines[chosen]!.freq > 0.25) frac = Math.min(frac, 0.04);
  const grade = (Object.keys(GRADES) as Grade[]).find((g) => frac <= GRADES[g].max)!;
  return { grade, loss, chosen, accuracy: Math.round(100 * Math.exp(-3.2 * Math.max(0, frac - 0.01))) };
}
