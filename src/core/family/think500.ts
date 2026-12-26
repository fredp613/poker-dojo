import { type Card, rankOf } from '../cards';
import type { Rng } from '../rng';
import {
  allBids, type Bid, BID_SUITS, fiveDeck, type FiveState, isJoker, kittySize, legalFive, ledSuit, NT, nameable, power, resting, suitIn, type Trick, trumpOf, trumpsIn, value, winning,
} from './five';
import { type Advice, without } from './types';

/**
 * How the players think in 500. They deal the cards they cannot see in many believable ways, play
 * each one out with simple good habits, and pick what does best on average. Nobody looks at a hand
 * they should not see: everything goes through `worlds`.
 */
interface Sim {
  hands: Card[][];
  trick: Trick;
  turn: number;
  trump: number;
  rest: number;
  /** Playing to lose every trick. */
  lose: number;
  won: number[];
}

const lowest = (cards: Card[], trump: number) => cards.reduce((a, b) => (worthOf(b, trump) < worthOf(a, trump) ? b : a));
const worthOf = (c: Card, trump: number) => (isJoker(c) ? 1000 : suitIn(c, trump) === trump ? 500 + power(c, trump, trump) : rankOf(c));

/** Quick good habits, used thousands of times a second. */
function habit(s: Sim): Card {
  const hand = s.hands[s.turn]!;
  const can = legalFive(hand, s.trick, s.trump);
  if (can.length === 1) return can[0]!;
  const t = s.trick;
  if (s.lose >= 0) {
    const low = (cs: Card[]) => cs.reduce((a, b) => (worthOf(b, s.trump) < worthOf(a, s.trump) ? b : a));
    const high = (cs: Card[]) => cs.reduce((a, b) => (worthOf(b, s.trump) > worthOf(a, s.trump) ? b : a));
    if (!t.plays.length) return low(can);
    const led = ledSuit(t, s.trump);
    const top = Math.max(...t.plays.map((p) => power(p.card, s.trump, led)));
    const under = can.filter((c) => power(c, s.trump, led) < top);
    // Get rid of the biggest card that does not win.
    if (s.turn === s.lose) return under.length ? high(under) : low(can);
    return under.length ? low(under) : high(can);
  }
  if (!t.plays.length) {
    const trumps = can.filter((c) => suitIn(c, s.trump) === s.trump);
    if (s.trump !== NT && trumps.length >= 3) return trumps.reduce((a, b) => (power(b, s.trump, s.trump) > power(a, s.trump, s.trump) ? b : a));
    const ace = can.find((c) => !isJoker(c) && rankOf(c) === 12 && suitIn(c, s.trump) !== s.trump);
    if (ace !== undefined) return ace;
    const plain = can.filter((c) => suitIn(c, s.trump) !== s.trump && !isJoker(c));
    return lowest(plain.length ? plain : can, s.trump);
  }
  const led = ledSuit(t, s.trump);
  const best = winning(t, s.trump);
  const top = power(t.plays.find((p) => p.seat === best)!.card, s.trump, led);
  const beat = can.filter((c) => power(c, s.trump, led) > top);
  const last = t.plays.length === (s.rest >= 0 ? 2 : 3);
  const friend = best % 2 === s.turn % 2;
  if (friend && (last || top >= 11)) return lowest(can, s.trump);
  if (!beat.length) return lowest(can, s.trump);
  const cheap = beat.reduce((a, b) => (power(b, s.trump, led) < power(a, s.trump, led) ? b : a));
  const strong = beat.reduce((a, b) => (power(b, s.trump, led) > power(a, s.trump, led) ? b : a));
  return last || power(cheap, s.trump, led) >= 500 ? cheap : strong;
}

function put(s: Sim, card: Card) {
  s.hands[s.turn] = without(s.hands[s.turn]!, card);
  const names = !s.trick.plays.length && s.trump === NT && isJoker(card);
  s.trick.plays.push({ seat: s.turn, card, ...(names ? { suit: longest(s.hands[s.turn]!) } : {}) });
  if (s.trick.plays.length === (s.rest >= 0 ? 3 : 4)) {
    s.turn = winning(s.trick, s.trump);
    s.won[s.turn]!++;
    s.trick = { leader: s.turn, plays: [] };
    return;
  }
  do s.turn = (s.turn + 1) % 4;
  while (s.turn === s.rest);
}
const longest = (hand: Card[], ok = [0, 1, 2, 3]) => {
  const n = ok.map((u) => hand.filter((c) => suitIn(c, NT) === u).reduce((a, c) => a + 1 + rankOf(c) / 12, 0));
  return ok[n.indexOf(Math.max(...n))] ?? 0;
};
function run(s: Sim) {
  for (let i = 0; i < 44 && s.hands.some((h, k) => h.length && k !== s.rest); i++) {
    if (s.lose >= 0 && s.won[s.lose]) return;
    put(s, habit(s));
  }
}

/** Believable hands for the players `me` cannot see, honouring suits they have shown they lack. */
export function worlds(g: FiveState, me: number, n: number, rng: Rng): Card[][][] {
  const trump = trumpOf(g);
  const open = g.high?.bid.t === 'misere' && g.high.bid.open && g.last ? g.high.seat : -1;
  const mine = g.seats[me]!.hand;
  const known = new Set([...mine, ...g.seen, ...(me === g.high?.seat ? g.buried : []), ...(open >= 0 ? g.seats[open]!.hand : [])]);
  const loose = fiveDeck(g.quebec).filter((c) => !known.has(c));
  const rest = resting(g);
  const others = [1, 2, 3].map((k) => (me + k) % 4).filter((s) => s !== open);
  const out: Card[][][] = [];
  for (let w = 0; w < n; w++) {
    let hands: Card[][] = [];
    for (let attempt = 0; attempt < 6; attempt++) {
      const pool = rng.shuffle([...loose]);
      hands = g.seats.map((s) => (s.id === me || s.id === open ? s.hand.filter((c) => c >= 0) : []));
      let ok = true;
      // Whoever has the most gaps picks first.
      for (const s of [...others].sort((a, b) => (g.void[b] ?? []).filter(Boolean).length - (g.void[a] ?? []).filter(Boolean).length)) {
        const need = g.seats[s]!.hand.length;
        for (let i = pool.length - 1; i >= 0 && hands[s]!.length < need; i--) if (s === rest || !g.void[s]?.[suitIn(pool[i]!, trump)]) hands[s]!.push(...pool.splice(i, 1));
        while (hands[s]!.length < need && pool.length) {
          ok = false;
          hands[s]!.push(pool.pop()!);
        }
      }
      if (ok) break;
    }
    out.push(hands);
  }
  return out;
}

export interface CardOption {
  card: Card;
  /** Average result, as a share of what your side wants. */
  score: number;
  tricks: number;
}
/** Every card you may play and how it does. */
export function weigh(g: FiveState, me: number, n: number, rng: Rng): CardOption[] {
  const trump = trumpOf(g);
  const bid = g.high!.bid;
  const can = legalFive(g.seats[me]!.hand, g.trick, trump);
  const deals = worlds(g, me, n, rng);
  const side = me % 2;
  const base = g.seats.map((s) => s.won);
  return can.map((card) => {
    let score = 0;
    let tricks = 0;
    for (const hands of deals) {
      const s: Sim = { hands: hands.map((h) => [...h]), trick: { leader: g.trick.leader, plays: [...g.trick.plays] }, turn: me, trump, rest: resting(g), lose: bid.t === 'misere' ? g.high!.seat : -1, won: [...base] };
      put(s, card);
      run(s);
      if (bid.t === 'misere') {
        const kept = s.won[g.high!.seat] === 0;
        score += kept === (me === g.high!.seat) ? 1 : 0;
      } else {
        const ours = s.won[side]! + s.won[side + 2]!;
        tricks += ours;
        const bidders = g.high!.seat % 2;
        const made = s.won[bidders]! + s.won[bidders + 2]! >= bid.n;
        score += ours / 40 + (made === (side === bidders) ? 1 : 0);
      }
    }
    return { card, score: score / deals.length, tricks: tricks / deals.length };
  }).sort((a, b) => b.score - a.score || worthOf(a.card, trump) - worthOf(b.card, trump));
}

/** Cards to throw away for a contract: short side suits go first, trumps, aces and jokers stay. */
export function discard(hand: Card[], n: number, bid: Bid): Card[] {
  if (bid.t === 'misere') {
    // High cards with nothing small under them are the danger.
    const risk = (c: Card) => (isJoker(c) ? 99 : rankOf(c) - 2.2 * hand.filter((o) => !isJoker(o) && o % 4 === c % 4 && rankOf(o) < rankOf(c)).length);
    return [...hand].sort((a, b) => risk(b) - risk(a)).slice(0, n);
  }
  const trump = bid.suit;
  const keep = (c: Card) => {
    if (isJoker(c) || suitIn(c, trump) === trump) return 100 + worthOf(c, trump);
    const u = suitIn(c, trump);
    const mates = hand.filter((o) => o !== c && suitIn(o, trump) === u);
    if (rankOf(c) === 12) return 60;
    if (rankOf(c) === 11 && mates.length) return 40 + (mates.some((o) => rankOf(o) === 12) ? 15 : 0);
    return rankOf(c) + (trump === NT ? mates.length * 2.5 : mates.length * 1.6);
  };
  return [...hand].sort((a, b) => keep(a) - keep(b)).slice(0, n);
}

export interface BidView {
  bid: Bid;
  /** Chance of making it. */
  p: number;
  tricks: number;
}
/** How each possible bid would do with this hand. */
export function weighBids(g: FiveState, me: number, n: number, rng: Rng): BidView[] {
  const hand = g.seats[me]!.hand;
  const loose = fiveDeck(g.quebec).filter((c) => !hand.includes(c));
  const k = kittySize(g);
  const out: BidView[] = [];
  const friend = [...g.bids].reverse().find((b) => b.seat === (me + 2) % 4 && b.bid?.t === 'tricks')?.bid;
  const sim = (bid: Bid, w: number) => {
    const pool = rng.shuffle([...loose]);
    const all = [...hand, ...pool.splice(0, k)];
    const drop = discard(all, k, bid);
    const hands = [0, 1, 2, 3].map((s) => (s === me ? all.filter((c) => !drop.includes(c)) : pool.splice(0, 10)));
    void w;
    const s: Sim = { hands, trick: { leader: me, plays: [] }, turn: me, trump: bid.t === 'tricks' ? bid.suit : NT, rest: bid.t === 'misere' ? (me + 2) % 4 : -1, lose: bid.t === 'misere' ? me : -1, won: [0, 0, 0, 0] };
    run(s);
    return bid.t === 'misere' ? s.won[me]! : s.won[me]! + s.won[(me + 2) % 4]!;
  };
  for (const suit of BID_SUITS) {
    const got = Array.from({ length: n }, (_, w) => sim({ t: 'tricks', n: 6, suit }, w));
    // A partner who bid this suit brings help the random deals do not show.
    const lift = friend?.t === 'tricks' && friend.suit === suit ? 1.2 : friend ? 0.4 : 0;
    const mean = got.reduce((a, b) => a + b, 0) / n + lift;
    for (let t = 6; t <= 10; t++) out.push({ bid: { t: 'tricks', n: t, suit }, tricks: mean, p: got.reduce((a, x) => a + Math.max(0, Math.min(1, x + lift - t + 1)), 0) / n });
  }
  if (hand.filter((c) => isJoker(c) || rankOf(c) >= 10).length <= 3) {
    const safe = Array.from({ length: n }, (_, w) => sim({ t: 'misere', open: false }, w)).filter((x) => x === 0).length / n;
    // Real opponents gang up better than these quick games do, most of all when they can see your cards.
    out.push({ bid: { t: 'misere', open: false }, p: safe * 0.85, tricks: 0 }, { bid: { t: 'misere', open: true }, p: safe ** 3 * 0.7, tricks: 0 });
  }
  return out;
}

const NEED = [0.5, 0.62, 0.57, 0.55];
export function chooseBid(g: FiveState, me: number, level: number, rng: Rng): { bid: Bid | null; views: BidView[] } {
  const views = weighBids(g, me, [0, 14, 30, 70][level]!, rng);
  const floor = g.high ? value(g.high.bid) : 0;
  const ours = g.high && g.high.seat % 2 === me % 2;
  const need = NEED[level]! + (ours ? 0.17 : 0);
  let best: BidView | null = null;
  const gain = (v: BidView) => value(v.bid) * (2 * v.p - 1);
  for (const v of views) if (value(v.bid) > floor && v.p >= need && (!best || gain(v) > gain(best))) best = v;
  if (!best) return { bid: null, views };
  // Say only as much as it takes: the cheapest bid in the same suit that still goes ahead.
  if (best.bid.t === 'tricks') {
    const { suit, n } = best.bid;
    if (!g.high) {
      const small = views.find((v) => v.bid.t === 'tricks' && v.bid.suit === suit && v.bid.n === Math.max(6, n - 1) && value(v.bid) > floor);
      if (small && level >= 2 && n >= 9) best = small;
    }
  }
  return { bid: best.bid, views };
}

const pct = (x: number) => `${Math.round(x * 100)}%`;
export type FiveMove = { t: 'bid'; bid: Bid | null } | { t: 'bury'; cards: Card[] } | { t: 'play'; card: Card; suit?: number };
/** Level 1 to 3 for the players, 4 for your coach. */
export function thinkFive(g: FiveState, me: number, level: number, rng: Rng): Advice<FiveMove> {
  if (g.phase === 'bid') {
    const { bid, views } = chooseBid(g, me, Math.min(3, level), rng);
    if (!bid) {
      const near = views.filter((v) => value(v.bid) > (g.high ? value(g.high.bid) : 0)).sort((a, b) => b.p - a.p)[0];
      return { move: { t: 'bid', bid: null }, label: 'Pass', why: near ? `The best bid left would work only about ${pct(near.p)} of the time.` : 'There is nothing higher worth bidding.' };
    }
    const v = views.find((x) => x.bid === bid)!;
    return { move: { t: 'bid', bid }, label: 'Bid', why: bid.t === 'misere' ? `Your cards are so low that you would lose every trick about ${pct(v.p)} of the time.` : `With this suit your side takes about ${v.tricks.toFixed(1)} tricks, and makes the bid about ${pct(v.p)} of the time.` };
  }
  if (g.phase === 'kitty') {
    const bid = g.high!.bid;
    return { move: { t: 'bury', cards: discard(g.seats[me]!.hand, kittySize(g), bid) }, label: 'Put these aside', why: bid.t === 'misere' ? 'High cards with nothing low beside them would win tricks.' : bid.suit === NT ? 'Keep aces and long suits.' : 'Keep trumps and aces, and empty a short suit so you can trump it.' };
  }
  const hand = g.seats[me]!.hand;
  const can = legalFive(hand, g.trick, trumpOf(g));
  const give = (card: Card, why: string): Advice<FiveMove> => ({ move: { t: 'play', card, suit: !g.trick.plays.length && trumpOf(g) === NT && isJoker(card) ? longest(without(hand, card), nameable(g)) : undefined }, label: 'Play this card', why });
  if (can.length === 1) return give(can[0]!, 'It is the only card you may play.');
  if (level === 1 && rng.next() < 0.25) return give(can[rng.int(can.length)]!, '');
  const opts = weigh(g, me, [0, 5, 14, 36, 70][level]!, rng);
  const best = opts[0]!;
  const worst = opts.at(-1)!;
  if (g.high!.bid.t === 'misere') return give(best.card, me === g.high!.seat ? `It gives you the best chance to lose every trick, about ${pct(best.score)}.` : `It is most likely to force a trick on them, about ${pct(best.score)}.`);
  return give(best.card, `Your side ends up with about ${best.tricks.toFixed(1)} tricks this way${best.tricks - worst.tricks > 0.4 ? `, against ${worst.tricks.toFixed(1)} with your weakest choice` : ''}.`);
}
export const canPlayFive = (g: FiveState) => legalFive(g.seats[g.turn]!.hand, g.trick, trumpOf(g));
export { allBids, trumpsIn };
