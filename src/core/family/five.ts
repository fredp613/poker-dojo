import { type Card, rankOf, suitOf } from '../cards';
import { Rng } from '../rng';
import { BLACK_JOKER, count, type FamilyBase, type Player, without } from './types';

/**
 * 500 for four, in partnerships: seats 0 and 2 against 1 and 3. Bids and tricks follow the usual
 * rules with Avondale scoring. The classic deck has 43 cards; the Quebec one has 46, with a
 * second joker and six cards in the kitty.
 */
export const NT = 4;
/** Trumps in bidding order: spades, clubs, diamonds, hearts, no trumps. */
export const BID_SUITS = [3, 0, 1, 2, NT] as const;
export type Bid = { t: 'tricks'; n: number; suit: number } | { t: 'misere'; open: boolean };

export interface Trick {
  leader: number;
  plays: { seat: number; card: Card; suit?: number }[];
}
export interface FiveState extends FamilyBase {
  game: 'five';
  quebec: boolean;
  seats: (Player & { id: number; hand: Card[]; won: number })[];
  dealer: number;
  phase: 'deal' | 'bid' | 'kitty' | 'play' | 'trick' | 'scored' | 'over';
  turn: number;
  bids: { seat: number; bid: Bid | null }[];
  high: { seat: number; bid: Bid } | null;
  kitty: Card[];
  /** What the winner of the bid threw away, known only to them. */
  buried: Card[];
  trick: Trick;
  last: Trick | null;
  /** Cards everyone has seen. */
  seen: Card[];
  /** Suits each player has run out of, by effective suit. */
  void: boolean[][];
  scores: [number, number];
  /** Points from the hand just played. */
  gained: [number, number];
  round: number;
  target: number;
  winner: number;
}

export const JOKER_SUIT = 5;
export const isJoker = (c: Card) => c >= 52;
export const value = (b: Bid) => (b.t === 'misere' ? (b.open ? 500 : 250) : 40 + 20 * BID_SUITS.indexOf(b.suit as 0) + 100 * (b.n - 6));
export const allBids = (): Bid[] => [
  ...[6, 7, 8, 9, 10].flatMap((n) => BID_SUITS.map((suit): Bid => ({ t: 'tricks', n, suit }))), { t: 'misere' as const, open: false }, { t: 'misere' as const, open: true },
].sort((a, b) => value(a) - value(b));
export const kittySize = (g: { quebec: boolean }) => (g.quebec ? 6 : 3);
export function fiveDeck(quebec: boolean): Card[] {
  const out: Card[] = [];
  for (let r = 2; r < 13; r++) for (let u = 0; u < 4; u++) if (r > 2 || quebec || u === 1 || u === 2) out.push(r * 4 + u);
  return quebec ? [...out, 52, BLACK_JOKER] : [...out, 52];
}
export const trumpOf = (g: Pick<FiveState, 'high'>) => (g.high?.bid.t === 'tricks' ? g.high.bid.suit : NT);
const partner = (s: number) => (s + 2) % 4;
/** The one who sits out while their partner plays a misère. */
export const resting = (g: Pick<FiveState, 'high'>) => (g.high?.bid.t === 'misere' ? partner(g.high.seat) : -1);
const sameColour = (a: number, b: number) => a + b === 3; // clubs 0 and spades 3, diamonds 1 and hearts 2

/** The suit a card belongs to once trumps are known. The left bower changes sides, and so do jokers. */
export function suitIn(c: Card, trump: number): number {
  if (isJoker(c)) return trump === NT ? JOKER_SUIT : trump;
  return trump !== NT && rankOf(c) === 9 && sameColour(suitOf(c), trump) ? trump : suitOf(c);
}
/** How high a card is in a trick where `led` was led. Below zero cannot win. */
export function power(c: Card, trump: number, led: number): number {
  if (isJoker(c)) return 1000 + c;
  const s = suitIn(c, trump);
  if (s === trump && trump !== NT) return 500 + (rankOf(c) !== 9 ? rankOf(c) : suitOf(c) === trump ? 90 : 80);
  return s === led ? rankOf(c) : -1;
}
export const ledSuit = (t: Trick, trump: number) => (t.plays.length ? (t.plays[0]!.suit ?? suitIn(t.plays[0]!.card, trump)) : -1);
export function winning(t: Trick, trump: number): number {
  const led = ledSuit(t, trump);
  return t.plays.reduce((a, b) => (power(b.card, trump, led) > power(a.card, trump, led) ? b : a)).seat;
}
export function legalFive(hand: Card[], t: Trick, trump: number): Card[] {
  const known = hand.filter((c) => c >= 0);
  if (!t.plays.length) return known;
  const led = ledSuit(t, trump);
  const follow = known.filter((c) => suitIn(c, trump) === led);
  return follow.length ? follow : known;
}

export function newFive(o: { players: Player[]; quebec: boolean; target: number; manual?: boolean; dealer?: number; rng?: Rng }): FiveState {
  const rng = o.rng ?? Rng.random();
  const dealer = o.dealer ?? rng.int(4);
  return {
    v: 1, game: 'five', manual: !!o.manual, rng: [...rng.s], quebec: o.quebec, seats: o.players.map((p, id) => ({ ...p, id, hand: [], won: 0 })), dealer: (dealer + 3) % 4, phase: 'deal', turn: 0,
    bids: [], high: null, kitty: [], buried: [], trick: { leader: 0, plays: [] }, last: null, seen: [], void: [], scores: [0, 0], gained: [0, 0], round: 0, target: o.target, winner: -1,
  };
}

export function dealFive(g: FiveState, mine?: Card[]) {
  g.round++;
  g.dealer = (g.dealer + 1) % 4;
  Object.assign(g, { bids: [], high: null, buried: [], last: null, seen: [], gained: [0, 0], void: g.seats.map(() => [false, false, false, false, false, false]), trick: { leader: 0, plays: [] }, phase: 'bid', turn: (g.dealer + 1) % 4 });
  if (g.manual) {
    if (mine?.length !== 10) throw new Error('Pick 10 cards');
    for (const s of g.seats) s.hand = s.id === 0 ? [...mine] : Array.from({ length: 10 }, () => -1);
    g.kitty = Array.from({ length: kittySize(g) }, () => -1);
  } else {
    const rng = new Rng(g.rng);
    const deck = rng.shuffle(fiveDeck(g.quebec));
    g.rng = rng.s;
    for (const s of g.seats) s.hand = deck.splice(0, 10);
    g.kitty = deck;
  }
  for (const s of g.seats) s.won = 0;
}

export const canBid = (g: FiveState, b: Bid) => g.phase === 'bid' && value(b) > (g.high ? value(g.high.bid) : 0);
export const passed = (g: FiveState, seat: number) => g.bids.some((b) => b.seat === seat && !b.bid);

export function bidFive(g: FiveState, b: Bid | null) {
  if (g.phase !== 'bid') throw new Error('Not now');
  if (b && !canBid(g, b)) throw new Error('Bid higher, or pass');
  g.bids.push({ seat: g.turn, bid: b });
  if (b) g.high = { seat: g.turn, bid: b };
  const out = g.seats.filter((s) => passed(g, s.id)).length;
  if (out === 4) {
    // Nobody wants it: throw the cards in.
    g.phase = 'scored';
    return;
  }
  const last = g.high && value(g.high.bid) >= 520;
  if (g.high && (out === 3 || last)) {
    g.turn = g.high.seat;
    g.phase = 'kitty';
    if (!g.manual) {
      g.seats[g.turn]!.hand.push(...g.kitty);
      g.kitty = [];
    }
    return;
  }
  do g.turn = (g.turn + 1) % 4;
  while (passed(g, g.turn));
}

/** At a real table you name the kitty's cards when you win the bid. */
export function takeKitty(g: FiveState, cards: Card[]) {
  if (g.phase !== 'kitty' || g.turn !== 0 || !g.kitty.length || cards.length !== g.kitty.length) throw new Error(`Pick ${g.kitty.length} cards`);
  g.seats[0]!.hand.push(...cards);
  g.kitty = [];
}
/** Put the unwanted cards aside. Other players at a real table do this out of sight. */
export function buryFive(g: FiveState, cards: Card[]) {
  const k = kittySize(g);
  const s = g.seats[g.turn]!;
  if (g.phase !== 'kitty') throw new Error('Not now');
  if (g.manual && g.turn !== 0) g.kitty = [];
  else {
    if (cards.length !== k || cards.some((c) => !s.hand.includes(c))) throw new Error(`Pick ${k} cards`);
    s.hand = s.hand.filter((c) => !cards.includes(c));
    g.buried = [...cards];
  }
  g.trick = { leader: g.turn, plays: [] };
  g.phase = 'play';
}

/** Suits that may be named when a joker is led with no trumps: any the leader has not run out of. */
export const nameable = (g: FiveState) => [0, 1, 2, 3].filter((u) => !g.void[g.turn]?.[u]);

export function playFive(g: FiveState, card: Card, suit?: number) {
  if (g.phase !== 'play') throw new Error('Not now');
  const s = g.seats[g.turn]!;
  const trump = trumpOf(g);
  const hidden = g.manual && s.id !== 0;
  if (!hidden && !legalFive(s.hand, g.trick, trump).includes(card)) throw new Error(s.hand.includes(card) ? 'Follow suit if you can' : 'That card is not in your hand');
  if (hidden && (g.seen.includes(card) || g.seats[0]!.hand.includes(card) || g.buried.includes(card))) throw new Error('That card is already out');
  const lead = !g.trick.plays.length;
  const names = lead && trump === NT && isJoker(card);
  if (names && (suit === undefined || suit < 0 || suit > 3)) throw new Error('Choose a suit');
  if (!lead) {
    const led = ledSuit(g.trick, trump);
    if (suitIn(card, trump) !== led && led < 4) g.void[s.id]![led] = true;
  }
  s.hand = hidden ? s.hand.slice(1) : without(s.hand, card);
  g.seen.push(card);
  g.trick.plays.push({ seat: s.id, card, ...(names ? { suit } : {}) });
  const rest = resting(g);
  if (g.trick.plays.length === (rest >= 0 ? 3 : 4)) {
    g.turn = winning(g.trick, trump);
    g.seats[g.turn]!.won++;
    g.phase = 'trick';
    return;
  }
  do g.turn = (g.turn + 1) % 4;
  while (g.turn === rest);
}

/** Clear the trick that everyone has now seen, and score the hand after the last one. */
export function nextTrick(g: FiveState) {
  if (g.phase !== 'trick') throw new Error('Not now');
  g.last = g.trick;
  g.trick = { leader: g.turn, plays: [] };
  const bidder = g.high!.seat;
  // A misère is over as soon as it fails.
  if (g.seats.every((s) => !s.hand.length || s.id === resting(g)) || (g.high!.bid.t === 'misere' && g.seats[bidder]!.won > 0)) return scoreFive(g);
  g.phase = 'play';
}

function scoreFive(g: FiveState) {
  const { seat, bid } = g.high!;
  const side = seat % 2;
  const mine = g.seats[seat]!.won + g.seats[partner(seat)]!.won;
  const made = bid.t === 'misere' ? g.seats[seat]!.won === 0 : mine >= bid.n;
  // Taking every trick is worth 250 when the bid was worth less.
  const win = bid.t === 'tricks' && mine === 10 ? Math.max(250, value(bid)) : value(bid);
  g.gained = [0, 0];
  g.gained[side as 0] = made ? win : -value(bid);
  if (bid.t === 'tricks') g.gained[(1 - side) as 0] = 10 * (10 - mine);
  g.scores = [g.scores[0] + g.gained[0], g.scores[1] + g.gained[1]];
  g.phase = 'scored';
  // Only a bid that was made can win the game. Falling to minus the target loses it.
  if (made && g.scores[side as 0] >= g.target) g.winner = side;
  else if (g.scores[side as 0] <= -g.target) g.winner = 1 - side;
  if (g.winner >= 0) g.phase = 'over';
}

/** Cards in the order you would hold them. */
export function sortFive(hand: Card[], trump: number): Card[] {
  const order = [3, 2, 0, 1];
  const at = (c: Card) => (suitIn(c, trump) === JOKER_SUIT || suitIn(c, trump) === trump ? -1 : order.indexOf(suitIn(c, trump)));
  return [...hand].sort((a, b) => at(a) - at(b) || power(b, trump, suitIn(b, trump)) - power(a, trump, suitIn(a, trump)));
}
export const trumpsIn = (hand: Card[], trump: number) => count(hand, (c) => c >= 0 && suitIn(c, trump) === trump);
