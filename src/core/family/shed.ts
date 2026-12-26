import { type Card, newDeck, rankOf, suitOf } from '../cards';
import { Rng } from '../rng';
import { type Advice, count, type FamilyBase, type Player, without } from './types';

/**
 * Crazy Eights, and Last Card, its cousin with a deck of its own. Both are the same game: match
 * the card on the pile, and be the first with nothing left.
 *
 * Last Card cards are numbered like ordinary ones: rank * 4 + colour, where ranks 10, 11 and 12 are
 * skip, reverse and draw two, 52 is wild and 53 is wild draw four. Second copies are 100 higher.
 */
export interface ShedSeat extends Player {
  id: number;
  hand: Card[];
  score: number;
}
export interface ShedState extends FamilyBase {
  game: 'eights' | 'last';
  seats: ShedSeat[];
  stock: Card[];
  pile: Card[];
  /** The suit or colour to match. */
  suit: number;
  turn: number;
  dir: 1 | -1;
  /** Cards taken this turn. */
  drew: number;
  phase: 'play' | 'owe' | 'count' | 'round' | 'over';
  /** Real cards you still have to pick up and tell the app about. */
  owe: number;
  round: number;
  starter: number;
  /** Points that win the game. 0 plays a single round. */
  target: number;
  /** Crazy Eights with twos, queens and aces that do something. */
  actions: boolean;
  winner: number;
  points: number;
}

export const SKIP = 10;
export const REVERSE = 11;
export const DRAW2 = 12;
export const WILD = 52;
export const WILD4 = 53;
export const faceOf = (c: Card) => c % 100;
export const isWild = (g: Pick<ShedState, 'game'>, c: Card) => (g.game === 'last' ? faceOf(c) >= WILD : rankOf(c) === 6);
const rank = (c: Card) => rankOf(faceOf(c));
export const colour = (c: Card) => suitOf(faceOf(c));

export function shedDeck(game: ShedState['game']): Card[] {
  if (game === 'eights') return newDeck();
  const out: Card[] = [];
  for (let c = 0; c < 52; c++) {
    out.push(c);
    if (c >= 4) out.push(c + 100); // one zero of each colour, two of everything else
  }
  for (const w of [WILD, WILD4]) for (let k = 0; k < 4; k++) out.push(w + k * 100);
  return out;
}

export const worth = (game: ShedState['game'], c: Card) => {
  if (game === 'last') return faceOf(c) >= WILD ? 50 : rank(c) >= SKIP ? 20 : rank(c);
  const r = rankOf(c);
  return r === 6 ? 50 : r === 12 ? 1 : r >= 8 ? 10 : r + 2;
};
export const dealSize = (game: ShedState['game'], n: number) => (game === 'last' ? 7 : n === 2 ? 7 : 5);

export function newShed(o: { game: ShedState['game']; players: Player[]; target: number; actions?: boolean; manual?: boolean; starter?: number; rng?: Rng }): ShedState {
  const rng = o.rng ?? Rng.random();
  const g: ShedState = {
    v: 1, game: o.game, manual: !!o.manual, rng: [...rng.s], seats: o.players.map((p, id) => ({ ...p, id, hand: [], score: 0 })), stock: [], pile: [], suit: 0, turn: 0, dir: 1, drew: 0,
    phase: 'round', owe: 0, round: 0, starter: (o.starter ?? rng.int(o.players.length)) - 1, target: o.target, actions: !!o.actions, winner: -1, points: 0,
  };
  g.rng = [...rng.s];
  return g;
}

/** Deal a round. At a real table, say what you hold and which card was turned up. */
export function startShed(g: ShedState, mine?: Card[], top?: Card) {
  const n = g.seats.length;
  const size = dealSize(g.game, n);
  g.round++;
  g.starter = (((g.starter + 1) % n) + n) % n;
  Object.assign(g, { turn: g.starter, dir: 1, drew: 0, owe: 0, winner: -1, points: 0, phase: 'play' });
  if (g.manual) {
    if (!mine || top === undefined || mine.length !== size) throw new Error(`Pick ${size} cards`);
    for (const s of g.seats) s.hand = s.id === 0 ? [...mine] : Array.from({ length: size }, () => -1);
    g.stock = Array.from({ length: shedDeck(g.game).length - size * n - 1 }, () => -1);
    g.pile = [top];
  } else {
    const rng = new Rng(g.rng);
    const deck = rng.shuffle(shedDeck(g.game));
    g.rng = rng.s;
    for (const s of g.seats) s.hand = deck.splice(0, size);
    // The first card on the pile is always a plain one.
    const plain = (c: Card) => !isWild(g, c) && !effect(g, c);
    const i = deck.findIndex(plain);
    g.pile = deck.splice(i, 1);
    g.stock = deck;
  }
  g.suit = isWild(g, g.pile[0]!) ? 0 : colour(g.pile[0]!);
}

type Effect = 'skip' | 'reverse' | 2 | 4 | null;
export function effect(g: Pick<ShedState, 'game' | 'actions'>, c: Card): Effect {
  if (g.game === 'last') return faceOf(c) === WILD4 ? 4 : faceOf(c) === WILD ? null : rank(c) === SKIP ? 'skip' : rank(c) === REVERSE ? 'reverse' : rank(c) === DRAW2 ? 2 : null;
  if (!g.actions) return null;
  const r = rankOf(c);
  return r === 0 ? 2 : r === 10 ? 'skip' : r === 12 ? 'reverse' : null;
}

export const topCard = (g: ShedState) => g.pile.at(-1)!;
export function fits(g: ShedState, c: Card, hand: Card[]): boolean {
  if (g.game === 'last' && faceOf(c) === WILD4) return !hand.some((x) => x >= 0 && !isWild(g, x) && colour(x) === g.suit);
  return isWild(g, c) || colour(c) === g.suit || (!isWild(g, topCard(g)) && rank(c) === rank(topCard(g)));
}
export const playable = (g: ShedState, seat = g.turn) => g.seats[seat]!.hand.filter((c) => c >= 0 && fits(g, c, g.seats[seat]!.hand));

const next = (g: ShedState, from: number, k = 1) => (((from + g.dir * k) % g.seats.length) + g.seats.length) % g.seats.length;
export const nextSeat = (g: ShedState) => next(g, g.turn);

/** Take one card from the stock, turning the pile over when it runs out. */
function take(g: ShedState): Card | null {
  if (!g.stock.length) {
    if (g.pile.length < 2) return null;
    const top = g.pile.pop()!;
    if (g.manual) g.stock = g.pile.map(() => -1);
    else {
      const rng = new Rng(g.rng);
      g.stock = rng.shuffle(g.pile);
      g.rng = rng.s;
    }
    g.pile = [top];
  }
  return g.stock.pop()!;
}

export function playShed(g: ShedState, card: Card, suit?: number) {
  if (g.phase !== 'play') throw new Error('Not now');
  const s = g.seats[g.turn]!;
  const hidden = g.manual && s.id !== 0;
  if (!hidden && !s.hand.includes(card)) throw new Error('That card is not in your hand');
  if (!fits(g, card, s.hand)) throw new Error('That card does not match');
  if (isWild(g, card) && (suit === undefined || suit < 0 || suit > 3)) throw new Error('Choose a suit');
  s.hand = hidden ? s.hand.slice(1) : without(s.hand, card);
  g.pile.push(card);
  g.suit = isWild(g, card) ? suit! : colour(card);
  g.drew = 0;
  if (!s.hand.length) return finishRound(g, s.id);
  const e = effect(g, card);
  if (e === 'reverse') g.dir = -g.dir as 1 | -1;
  const skip = e === 'skip' || typeof e === 'number' || (e === 'reverse' && g.seats.length === 2);
  if (typeof e === 'number') {
    const to = next(g, g.turn);
    if (g.manual && to === 0) {
      g.owe = e;
      g.phase = 'owe';
    } else for (let i = 0; i < e; i++) {
      const c = take(g);
      if (c !== null) g.seats[to]!.hand.push(c);
    }
  }
  g.turn = next(g, g.turn, skip ? 2 : 1);
}

/** At a real table: the cards you just had to pick up. */
export function receive(g: ShedState, cards: Card[]) {
  if (g.phase !== 'owe' || cards.length !== g.owe) throw new Error(`Pick ${g.owe} cards`);
  for (const c of cards) {
    take(g);
    g.seats[0]!.hand.push(c);
  }
  g.owe = 0;
  g.phase = 'play';
}

export const canDraw = (g: ShedState) => g.phase === 'play' && (g.game === 'last' ? g.drew === 0 : true) && (g.stock.length > 0 || g.pile.length > 1);
export const canPass = (g: ShedState) => g.phase === 'play' && (g.game === 'last' ? g.drew > 0 || !canDraw(g) : !canDraw(g) || (g.manual && g.drew > 0));
export function drawShed(g: ShedState, card?: Card): Card {
  if (!canDraw(g)) throw new Error('No more cards to draw');
  const mine = g.turn === 0;
  if (g.manual && mine && card === undefined) throw new Error('Pick 1 cards');
  const c = take(g)!;
  const got = g.manual && mine ? card! : c;
  g.seats[g.turn]!.hand.push(got);
  g.drew++;
  return got;
}
export function passShed(g: ShedState) {
  if (!canPass(g)) throw new Error('Draw a card first');
  g.drew = 0;
  g.turn = nextSeat(g);
}

function finishRound(g: ShedState, winner: number) {
  g.winner = winner;
  const rest = g.seats.flatMap((s) => s.hand);
  if (rest.includes(-1)) {
    g.phase = 'count';
    return;
  }
  score(g, rest.reduce((a, c) => a + worth(g.game, c), 0));
}
function score(g: ShedState, points: number) {
  g.points = points;
  g.seats[g.winner]!.score += points;
  g.phase = !g.target || g.seats[g.winner]!.score >= g.target ? 'over' : 'round';
}
/** At a real table: the points left in everyone's hands. */
export function countUp(g: ShedState, points: number) {
  if (g.phase !== 'count' || !(points >= 0)) throw new Error('Enter the points');
  score(g, Math.round(points));
}

/** The suit you hold most of, not counting wild cards. */
export function bestSuit(g: ShedState, hand: Card[]): number {
  const n = [0, 1, 2, 3].map((u) => count(hand, (c) => c >= 0 && !isWild(g, c) && colour(c) === u));
  return n.indexOf(Math.max(...n));
}

export type ShedMove = { t: 'play'; card: Card; suit?: number } | { t: 'draw' } | { t: 'pass' };
/** 1 plays anything that fits, 2 keeps its wild cards, 3 also watches who is about to go out. */
export function thinkShed(g: ShedState, level: number, rng: Rng): Advice<ShedMove> {
  const hand = g.seats[g.turn]!.hand;
  const can = playable(g);
  if (!can.length) return canDraw(g) ? { move: { t: 'draw' }, label: 'Draw a card', why: 'Nothing in your hand matches the pile.' } : { move: { t: 'pass' }, label: 'Pass', why: 'You cannot play and there is nothing to draw.' };
  const give = (card: Card, why: string): Advice<ShedMove> => ({ move: { t: 'play', card, suit: isWild(g, card) ? bestSuit(g, without(hand, card)) : undefined }, label: 'Play this card', why });
  if (level === 1) return give(can[rng.int(can.length)]!, '');
  const danger = g.seats[nextSeat(g)]!.hand.length <= 2;
  const rate = (c: Card) => {
    const left = without(hand, c);
    let x = worth(g.game, c) / 25;
    if (isWild(g, c)) x -= hand.length <= 2 ? 0 : 6;
    // Stay in a suit you can follow up.
    else x += 1.1 * count(left, (o) => !isWild(g, o) && colour(o) === colour(c)) + 0.5 * count(left, (o) => !isWild(g, o) && rank(o) === rank(c));
    const e = effect(g, c);
    if (level >= 3 && e) x += danger ? 7 : -0.6;
    if (level >= 3 && danger && isWild(g, c)) x += 4;
    return x;
  };
  const best = can.reduce((a, b) => (rate(b) > rate(a) ? b : a));
  const same = count(without(hand, best), (o) => !isWild(g, o) && colour(o) === colour(best));
  const why = hand.length === 1 ? 'It is your last card. You win the round.'
    : effect(g, best) && danger ? 'The next player is nearly out, so slow them down.'
      : isWild(g, best) ? (can.length === 1 ? 'It is the only card that fits. Choose the suit you hold most of.' : 'Use it now to steer the game to the suit you hold most of.')
        : same > 0 ? 'You keep more cards of the same suit, so you can follow up.' : can.some((c) => isWild(g, c)) ? 'Save your wild card for when nothing else fits.' : worth(g.game, best) >= 10 ? 'It is worth the most points if you are caught holding it.' : 'It fits, and leaves your better cards for later.';
  return give(best, why);
}
