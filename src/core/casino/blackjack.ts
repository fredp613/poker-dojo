import type { Card } from '../cards';
import { Rng } from '../rng';
import { cents, closeRound, type HouseBase, type SeatIn, seat } from './types';

export interface BjRules {
  decks: number;
  /** Dealer draws on soft 17. */
  h17: boolean;
  /** Double after a split. */
  das: boolean;
  /** What a natural pays, to 1. */
  natural: 1.5 | 1.2;
  surrender: boolean;
  /** Share of the shoe dealt before a shuffle. */
  deep: number;
}
export type BjMove = 'hit' | 'stand' | 'double' | 'split' | 'surrender';
export interface BjHand {
  cards: Card[];
  bet: number;
  doubled: boolean;
  split: boolean;
  over: boolean;
  gave: boolean;
  /** Money returned, stake included, once settled. */
  back: number;
}
export interface BjState extends HouseBase {
  game: 'blackjack';
  rules: BjRules;
  phase: 'bet' | 'insure' | 'play' | 'dealer' | 'done';
  shoe: Card[];
  /** Cards dealt from this shoe, for counting. */
  seen: Card[];
  dealer: Card[];
  hands: BjHand[][];
  turn: { seat: number; hand: number };
  insured: number[];
}

/** 1 for an ace, 10 for tens and faces. */
export const value = (c: Card) => {
  const r = c >> 2;
  return r === 12 ? 1 : Math.min(10, r + 2);
};
export function count(cs: Card[]): { total: number; soft: boolean } {
  let t = 0;
  let ace = false;
  for (const c of cs) {
    t += value(c);
    if (value(c) === 1) ace = true;
  }
  return ace && t <= 11 ? { total: t + 10, soft: true } : { total: t, soft: false };
}
export const isNatural = (h: { cards: Card[]; split: boolean }) => h.cards.length === 2 && !h.split && count(h.cards).total === 21;
export const totalText = (cs: Card[]) => {
  const c = count(cs);
  return cs.length === 2 && c.total === 21 ? 'Blackjack' : c.total > 21 ? `Bust, ${c.total}` : c.soft && c.total < 21 ? `Soft ${c.total}` : String(c.total);
};

// --- Exact play --------------------------------------------------------------------------------
/** Chance of drawing each value, 1–10, given the cards still unseen. Index 0 is unused. */
export type Mix = number[];
export function mixOf(rules: BjRules, seen: Card[]): Mix {
  const n = Array.from({ length: 11 }, (_, v) => (v === 0 ? 0 : (v === 10 ? 16 : 4) * rules.decks));
  for (const c of seen) n[value(c)]!--;
  const all = n.reduce((a, b) => a + Math.max(0, b), 0);
  return n.map((x) => Math.max(0, x) / all);
}

/** Works out what every choice is worth, treating the unseen cards as a very deep shoe of the same mix. */
export class Book {
  private dealt = new Map<number, number[]>();
  private memo = new Map<number, number>();
  constructor(private r: BjRules, private p: Mix) {}

  /** Dealer finishing on 17–21 or bust, once they have checked for a natural. */
  dealer(up: number): number[] {
    let d = this.dealt.get(up);
    if (d) return d;
    d = [0, 0, 0, 0, 0, 0];
    const go = (t: number, soft: boolean, q: number) => {
      if (q < 1e-12) return;
      if (t > 21) {
        if (soft) return go(t - 10, false, q);
        d![5]! += q;
        return;
      }
      if (t > 17 || (t === 17 && !(soft && this.r.h17))) {
        d![t - 17]! += q;
        return;
      }
      for (let v = 1; v <= 10; v++) add(t, soft, v, q * this.p[v]!);
    };
    const add = (t: number, soft: boolean, v: number, q: number) => (v === 1 && t + 11 <= 21 ? go(t + 11, true, q) : go(t + v, soft, q));
    const bar = up === 1 ? 10 : up === 10 ? 1 : 0;
    const rest = 1 - (bar ? this.p[bar]! : 0);
    for (let v = 1; v <= 10; v++) if (v !== bar) add(up === 1 ? 11 : up, up === 1, v, this.p[v]! / rest);
    this.dealt.set(up, d);
    return d;
  }
  stand(t: number, up: number): number {
    if (t > 21) return -1;
    const d = this.dealer(up);
    let ev = d[5]!;
    for (let k = 17; k <= 21; k++) ev += d[k - 17]! * (t > k ? 1 : t < k ? -1 : 0);
    return ev;
  }
  private after(t: number, soft: boolean, v: number): [number, boolean] {
    if (v === 1 && t + 11 <= 21) return [t + 11, true];
    const x = t + v;
    return x > 21 && soft ? [x - 10, false] : [x, soft];
  }
  hit(t: number, soft: boolean, up: number): number {
    const key = t * 100 + up * 2 + (soft ? 1 : 0);
    const m = this.memo.get(key);
    if (m !== undefined) return m;
    let ev = 0;
    for (let v = 1; v <= 10; v++) {
      const [x, s] = this.after(t, soft, v);
      ev += this.p[v]! * (x > 21 ? -1 : Math.max(this.stand(x, up), this.hit(x, s, up)));
    }
    this.memo.set(key, ev);
    return ev;
  }
  double(t: number, soft: boolean, up: number): number {
    let ev = 0;
    for (let v = 1; v <= 10; v++) ev += this.p[v]! * this.stand(this.after(t, soft, v)[0], up);
    return 2 * ev;
  }
  split(v: number, up: number): number {
    let ev = 0;
    for (let w = 1; w <= 10; w++) {
      const [t, s] = v === 1 ? (w === 1 ? [12, true] as const : [11 + w, true] as const) : w === 1 ? ([v + 11, true] as const) : ([v + w, false] as const);
      const best = v === 1 ? this.stand(t, up) : Math.max(this.stand(t, up), this.hit(t, s, up), this.r.das ? this.double(t, s, up) : -9);
      ev += this.p[w]! * best;
    }
    return 2 * ev;
  }
  /** Chance that one more card busts this hand. */
  bust(t: number, soft: boolean): number {
    if (soft) return 0;
    let q = 0;
    for (let v = 1; v <= 10; v++) if (t + v > 21) q += this.p[v]!;
    return q;
  }
}

export interface BjLine {
  move: BjMove;
  ev: number;
}
/** Every legal choice for a hand, best first. */
export function lines(g: BjState, s = g.turn.seat, i = g.turn.hand): BjLine[] {
  const h = g.hands[s]![i]!;
  const book = new Book(g.rules, mixOf(g.rules, visible(g)));
  const up = value(g.dealer[0]!);
  const { total, soft } = count(h.cards);
  return moves(g, s, i).map((move) => ({
    move, ev: move === 'stand' ? book.stand(total, up) : move === 'hit' ? book.hit(total, soft, up) : move === 'double' ? book.double(total, soft, up) : move === 'split' ? book.split(value(h.cards[0]!), up) : -0.5,
  })).sort((a, b) => b.ev - a.ev);
}
/** Cards the players have seen: everything dealt except the dealer's hole card. */
export const visible = (g: BjState) => (g.phase === 'dealer' || g.phase === 'done' ? g.seen : g.seen.filter((_, i) => i !== g.seen.lastIndexOf(g.dealer[1]!)));

/** Hi-lo running count, and the true count per deck left. */
export function hilo(cards: Card[], decks: number) {
  const running = cards.reduce((a, c) => a + (value(c) === 1 || value(c) === 10 ? -1 : value(c) <= 6 ? 1 : 0), 0);
  const left = Math.max(0.5, (52 * decks - cards.length) / 52);
  return { running, left, true: running / left };
}

/** The house edge with perfect play from a full shoe, as a share of the first bet. */
export function houseEdge(r: BjRules): number {
  const p = mixOf(r, []);
  const b = new Book(r, p);
  let ev = 0;
  for (let up = 1; up <= 10; up++) {
    const nat = up === 1 ? p[10]! : up === 10 ? p[1]! : 0;
    for (let x = 1; x <= 10; x++) for (let y = 1; y <= 10; y++) {
      const q = p[up]! * p[x]! * p[y]!;
      const t = x + y + (x === 1 || y === 1 ? 10 : 0);
      const soft = x === 1 || y === 1;
      if (t === 21) {
        ev += q * (1 - nat) * r.natural;
        continue;
      }
      const play = Math.max(b.stand(t, up), b.hit(t, soft, up), b.double(t, soft, up), x === y ? b.split(x, up) : -9, r.surrender ? -0.5 : -9);
      ev += q * (nat * -1 + (1 - nat) * play);
    }
  }
  return -ev;
}

// --- The game ---------------------------------------------------------------------------------------
export function newBlackjack(o: { level: number; rules: BjRules; min: number; max: number; bank: number; players: SeatIn[]; rng: Rng }): BjState {
  return { v: 1, game: 'blackjack', level: o.level, rules: o.rules, rng: o.rng.s, round: 0, min: o.min, max: o.max, hero: 0, seats: o.players.map((p, i) => seat(i, p, o.bank)), phase: 'bet', shoe: [], seen: [], dealer: [], hands: [], turn: { seat: 0, hand: 0 }, insured: [] };
}
const draw = (g: BjState) => {
  const c = g.shoe.pop()!;
  g.seen.push(c);
  return c;
};
/** People act in seating order and you go last, so the table plays out in front of you. */
export const order = (g: BjState) => [...g.seats.keys()].slice(1).concat(0).filter((i) => g.hands[i]?.length);

export function betBlackjack(g: BjState, id: number, _spot: string, amount: number): boolean {
  const s = g.seats[id]!;
  if (g.phase !== 'bet' || !(amount > 0) || amount > s.bank || (s.bets.main ?? 0) + amount > g.max) return false;
  s.bank = cents(s.bank - amount);
  s.bets.main = cents((s.bets.main ?? 0) + amount);
  return true;
}

/** Returns true when the shoe was shuffled first. */
export function dealBlackjack(g: BjState): boolean {
  const all = 52 * g.rules.decks;
  const fresh = !g.shoe.length || g.seen.length > all * g.rules.deep;
  if (fresh) {
    g.shoe = new Rng(g.rng).shuffle(Array.from({ length: all }, (_, i) => i % 52));
    g.seen = [];
  }
  g.round++;
  g.hands = g.seats.map((s) => (s.bets.main ? [{ cards: [], bet: s.bets.main, doubled: false, split: false, over: false, gave: false, back: 0 }] : []));
  g.insured = g.seats.map(() => 0);
  g.dealer = [];
  const seats = order(g);
  for (let k = 0; k < 2; k++) {
    for (const i of seats) g.hands[i]![0]!.cards.push(draw(g));
    g.dealer.push(draw(g));
  }
  if (value(g.dealer[0]!) === 1) g.phase = 'insure';
  else afterPeek(g);
  return fresh;
}
/** Insurance costs half the bet and pays 2 to 1 if the hole card is a ten. */
export function insure(g: BjState, id: number, yes: boolean) {
  const s = g.seats[id]!;
  const x = cents((s.bets.main ?? 0) / 2);
  if (g.phase !== 'insure' || !yes || !x || x > s.bank) return;
  s.bank = cents(s.bank - x);
  g.insured[id] = x;
}
export const insuranceEv = (g: BjState) => mixOf(g.rules, visible(g))[10]! * 3 - 1;

/** The dealer looks under a ten or an ace before anyone plays. */
export function afterPeek(g: BjState) {
  g.turn = { seat: -1, hand: 0 };
  if (count(g.dealer).total === 21) return finish(g);
  g.phase = 'play';
  advance(g);
}
function advance(g: BjState) {
  for (const s of order(g)) for (let i = 0; i < g.hands[s]!.length; i++) {
    const h = g.hands[s]![i]!;
    if (h.cards.length === 1) h.cards.push(draw(g));
    const t = count(h.cards).total;
    if (t >= 21 || (h.split && value(h.cards[0]!) === 1)) h.over = true;
    if (!h.over) {
      g.turn = { seat: s, hand: i };
      return;
    }
  }
  g.phase = 'dealer';
}
export function moves(g: BjState, s = g.turn.seat, i = g.turn.hand): BjMove[] {
  const h = g.hands[s]?.[i];
  if (g.phase !== 'play' || !h || h.over) return [];
  const out: BjMove[] = ['hit', 'stand'];
  const two = h.cards.length === 2;
  const can = g.seats[s]!.bank >= h.bet;
  if (two && can && (!h.split || g.rules.das)) out.push('double');
  if (two && can && value(h.cards[0]!) === value(h.cards[1]!) && g.hands[s]!.length < 4) out.push('split');
  if (two && g.rules.surrender && !h.split) out.push('surrender');
  return out;
}
export function move(g: BjState, m: BjMove): boolean {
  if (!moves(g).includes(m)) return false;
  const { seat: s, hand: i } = g.turn;
  const h = g.hands[s]![i]!;
  const who = g.seats[s]!;
  if (m === 'hit') h.cards.push(draw(g));
  if (m === 'stand') h.over = true;
  if (m === 'surrender') h.over = h.gave = true;
  if (m === 'double') {
    who.bank = cents(who.bank - h.bet);
    who.bets.main = cents(who.bets.main! + h.bet);
    h.bet *= 2;
    h.doubled = h.over = true;
    h.cards.push(draw(g));
  }
  if (m === 'split') {
    who.bank = cents(who.bank - h.bet);
    who.bets.main = cents(who.bets.main! + h.bet);
    h.split = true;
    g.hands[s]!.splice(i + 1, 0, { cards: [h.cards.pop()!], bet: h.bet, doubled: false, split: true, over: false, gave: false, back: 0 });
    h.cards.push(draw(g));
  }
  advance(g);
  return true;
}
/** One dealer card at a time, so it can be shown. Returns null when the dealer is finished. */
export function dealerStep(g: BjState): Card | null {
  if (g.phase !== 'dealer') return null;
  const live = g.hands.flat().some((h) => !h.gave && count(h.cards).total <= 21 && !isNatural(h));
  const { total, soft } = count(g.dealer);
  if (live && (total < 17 || (total === 17 && soft && g.rules.h17))) {
    const c = draw(g);
    g.dealer.push(c);
    return c;
  }
  finish(g);
  return null;
}
function finish(g: BjState) {
  const d = count(g.dealer).total;
  const dNat = g.dealer.length === 2 && d === 21;
  g.phase = 'done';
  g.seats.forEach((s, id) => {
    if (!g.hands[id]!.length) {
      s.net = 0;
      return;
    }
    let back = 0;
    let stake = g.insured[id]!;
    if (dNat) back += g.insured[id]! * 3;
    for (const h of g.hands[id]!) {
      const t = count(h.cards).total;
      stake += h.bet;
      h.back = cents(h.gave ? h.bet / 2 : t > 21 ? 0 : isNatural(h) ? (dNat ? h.bet : h.bet * (1 + g.rules.natural)) : dNat ? 0 : d > 21 || t > d ? h.bet * 2 : t === d ? h.bet : 0);
      back += h.back;
    }
    s.last = { main: g.hands[id]![0]!.bet / (g.hands[id]![0]!.doubled ? 2 : 1) };
    s.bets = {};
    s.bank = cents(s.bank + back);
    closeRound(s, back - stake, g.min);
  });
}
