import { type Card, newDeck, rankOf } from '../cards';
import { Rng } from '../rng';
import type { FamilyBase, Player } from './types';

/** War: turn a card each, the highest takes them all, and ties are fought over with three more face down. */
export interface WarSeat extends Player {
  id: number;
  /** Next card first. */
  deck: Card[];
}
export interface WarState extends FamilyBase {
  game: 'war';
  seats: WarSeat[];
  /** What each player has put down this battle. Even places are face up. */
  down: { card: Card; up: boolean }[][];
  /** Players still fighting for the pile. */
  fighting: number[];
  phase: 'flip' | 'war' | 'take' | 'over';
  battles: number;
  wars: number;
  /** Battles to play. 0 goes on until one player has every card. */
  limit: number;
  winner: number;
}

export function newWar(o: { players: Player[]; limit: number; manual?: boolean; rng?: Rng }): WarState {
  const rng = o.rng ?? Rng.random();
  const deck = rng.shuffle(newDeck());
  const n = o.players.length;
  const each = Math.floor(52 / n);
  return {
    v: 1, game: 'war', manual: !!o.manual, rng: [...rng.s], seats: o.players.map((p, id) => ({ ...p, id, deck: o.manual ? Array.from({ length: each }, () => -1) : deck.slice(id * each, (id + 1) * each) })),
    down: o.players.map(() => []), fighting: [], phase: 'flip', battles: 0, wars: 0, limit: o.limit, winner: -1,
  };
}

/** Who has to turn a card face up next. */
export const turning = (g: WarState): number[] => (g.phase === 'flip' ? g.seats.filter((s) => s.deck.length).map((s) => s.id) : g.phase === 'war' ? g.fighting.filter((i) => g.seats[i]!.deck.length) : []);

/** One step: turn cards, fight a war, or collect. At a real table, say which cards came up. */
export function stepWar(g: WarState, came: Record<number, Card> = {}) {
  if (g.phase === 'over') return;
  if (g.phase === 'take') return collect(g);
  const who = turning(g);
  if (g.manual && who.some((i) => came[i] === undefined)) throw new Error('Enter every card');
  const put = (i: number, up: boolean) => {
    const c = g.seats[i]!.deck.shift()!;
    g.down[i]!.push({ card: up && g.manual ? came[i]! : c, up });
  };
  if (g.phase === 'war') {
    g.wars++;
    for (const i of who) for (let k = 0; k < 3 && g.seats[i]!.deck.length > 1; k++) put(i, false);
  } else g.battles++;
  for (const i of who) put(i, true);
  const show = (i: number) => rankOf(g.down[i]!.at(-1)!.card);
  const top = Math.max(...who.map(show));
  const best = who.filter((i) => show(i) === top);
  if (best.length > 1 && best.some((i) => g.seats[i]!.deck.length)) {
    // Someone with no cards left cannot fight, and loses the war.
    g.fighting = best.filter((i) => g.seats[i]!.deck.length);
    if (g.fighting.length > 1) {
      g.phase = 'war';
      return;
    }
    g.winner = g.fighting[0]!;
  } else g.winner = best[0]!;
  g.fighting = [];
  g.phase = 'take';
}

function collect(g: WarState) {
  const pot = g.down.flat().map((x) => (g.manual ? -1 : x.card));
  const rng = new Rng(g.rng);
  // A fixed order could go round for ever, so the cards go under in any order.
  g.seats[g.winner]!.deck.push(...rng.shuffle(pot));
  g.rng = rng.s;
  g.down = g.seats.map(() => []);
  const alive = g.seats.filter((s) => s.deck.length);
  if (alive.length === 1 || (g.limit && g.battles >= g.limit)) {
    const most = Math.max(...g.seats.map((s) => s.deck.length));
    const top = g.seats.filter((s) => s.deck.length === most);
    g.winner = top.length === 1 ? top[0]!.id : -1;
    g.phase = 'over';
  } else g.phase = 'flip';
}
