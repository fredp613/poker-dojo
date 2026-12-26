export type { Card } from './cards';
import { type Card, newDeck, rankOf, suitOf } from './cards';
import { evalA5, evalHigh } from './eval';
import { Rng, type RngState } from './rng';
import { handValue, type Variant, type VariantId, VARIANTS } from './variants';
import { levelAt, type Stakes } from './tournament';

export type Mode = 'tournament' | 'cash';

export interface Seat {
  id: number;
  name: string;
  avatar: string;
  /** null for the human player. */
  bot: { level: number; style: string } | null;
  stack: number;
  startStack: number;
  hole: Card[];
  /** Parallel to `hole`: true when that card is face up (stud, and at showdown). */
  up: boolean[];
  folded: boolean;
  allIn: boolean;
  /** Out of the tournament, or sitting out. */
  out: boolean;
  /** Chips put in on the current betting round. */
  bet: number;
  /** Chips put in over the whole hand. */
  total: number;
  acted: boolean;
  /** The bet this player last responded to, used to decide whether raising is still open. */
  faced: number;
  last: string;
  drew: number;
  place: number;
  /** Extra chips bought in a cash game. */
  bought: number;
}

export type ActionType = 'fold' | 'check' | 'call' | 'raise' | 'draw';
export interface Action {
  type: ActionType;
  /** For raises and bets: the total this round to raise to. */
  to?: number;
  /** For draws: indexes into the hole cards to throw away. */
  discard?: number[];
}

export interface LogEntry {
  seat: number;
  street: number;
  type: ActionType;
  toCall: number;
  pot: number;
  amount: number;
  allIn: boolean;
  board: number;
  /** Cards the player held when acting. */
  cards: number;
  drew?: number;
  raises: number;
}

export interface PotResult {
  amount: number;
  eligible: number[];
  winners: { seat: number; amount: number; half: 'all' | 'high' | 'low' }[];
}

export type GameEvent =
  | { t: 'hand'; handNo: number; button: number }
  | { t: 'post'; seat: number; amount: number; kind: 'ante' | 'blind' | 'bring-in' }
  | { t: 'deal'; seat: number; card: Card; index: number; up: boolean }
  | { t: 'action'; seat: number; type: ActionType; amount: number; to: number; allIn: boolean; opening: boolean }
  | { t: 'discard'; seat: number; indexes: number[] }
  | { t: 'collect' }
  | { t: 'refund'; seat: number; amount: number }
  | { t: 'board'; cards: Card[]; from: number }
  | { t: 'street'; index: number; name: string }
  | { t: 'show'; seat: number }
  | { t: 'win'; seat: number; amount: number; pot: number; half: 'all' | 'high' | 'low' }
  | { t: 'level'; level: number }
  | { t: 'bust'; seat: number; place: number }
  | { t: 'end' };

export interface GameState {
  v: 1;
  variant: VariantId;
  mode: Mode;
  seats: Seat[];
  hero: number;
  button: number;
  handNo: number;
  level: number;
  handsPerLevel: number;
  stakes: Stakes;
  startingStack: number;
  /** `cards` and `show` happen only at a real table: the game waits to be told what was dealt or shown. */
  phase: 'idle' | 'bet' | 'draw' | 'cards' | 'show' | 'done' | 'over';
  street: number;
  board: Card[];
  deck: Card[];
  muck: Card[];
  toAct: number;
  currentBet: number;
  /** Size of the last full bet or raise. */
  raiseSize: number;
  raises: number;
  log: LogEntry[];
  results: PotResult[];
  rng: RngState;
  /** A real table: people deal the cards and make the moves, and the app only follows. Unknown cards are -1. */
  manual?: true;
  /** Money is counted in cents. */
  cents?: true;
  /** Suggested bets are rounded to this many chips. */
  grain?: number;
  /** Take effect when the next hand is dealt. */
  nextStakes?: Stakes;
  nextButton?: number;
}

export interface NewGame {
  variant: VariantId;
  mode: Mode;
  players: { name: string; avatar: string; bot: Seat['bot']; stack?: number }[];
  hero?: number;
  startingStack?: number;
  handsPerLevel?: number;
  stakes?: Stakes;
  rng?: Rng;
  manual?: { button: number; cents: boolean };
}

export function newGame(o: NewGame): GameState {
  const rng = o.rng ?? Rng.random();
  const stakes = o.stakes ?? levelAt(0);
  const stack = o.startingStack ?? (o.mode === 'cash' ? stakes.bb * 100 : 1500);
  return {
    v: 1, variant: o.variant, mode: o.mode, hero: o.hero ?? 0,
    seats: o.players.map((p, id) => ({
      id, name: p.name, avatar: p.avatar, bot: p.bot, stack: p.stack ?? stack, startStack: p.stack ?? stack, hole: [], up: [], folded: true, allIn: false, out: false,
      bet: 0, total: 0, acted: false, faced: 0, last: '', drew: -1, place: 0, bought: p.stack ?? stack,
    })),
    button: rng.int(o.players.length), handNo: 0, level: 0, handsPerLevel: o.handsPerLevel ?? 8, stakes, startingStack: stack,
    phase: 'idle', street: 0, board: [], deck: [], muck: [], toAct: -1, currentBet: 0, raiseSize: 0, raises: 0, log: [], results: [], rng: [...rng.s],
    ...(o.manual ? { manual: true as const, nextButton: o.manual.button, grain: grainOf(stakes), ...(o.manual.cents ? { cents: true as const } : {}) } : {}),
  };
}

/** Nobody bets in smaller steps than the small blind. */
export const grainOf = (s: Stakes) => Math.max(1, s.sb || s.bb);

export const variantOf = (g: { variant: VariantId }): Variant => VARIANTS[g.variant];
export const potTotal = (g: { seats: { total: number }[] }) => g.seats.reduce((a, s) => a + s.total, 0);
export const live = (g: GameState) => g.seats.filter((s) => !s.folded && !s.out);

function next(g: GameState, from: number, ok: (s: Seat) => boolean): number {
  const n = g.seats.length;
  for (let i = 1; i <= n; i++) {
    const s = g.seats[(from + i) % n]!;
    if (ok(s)) return s.id;
  }
  return -1;
}

const canAct = (s: Seat) => !s.folded && !s.out && !s.allIn;

function pay(s: Seat, amount: number): number {
  const a = Math.min(amount, s.stack);
  s.stack -= a;
  s.bet += a;
  s.total += a;
  if (s.stack === 0) s.allIn = true;
  return a;
}

function draw(g: GameState): Card {
  if (g.manual) return -1;
  if (g.deck.length === 0) {
    // Triple draw can exhaust the deck: reshuffle the discards, as a dealer would.
    const rng = new Rng(g.rng);
    g.deck = rng.shuffle(g.muck);
    g.muck = [];
    g.rng = rng.s;
  }
  return g.deck.pop()!;
}

function deal(g: GameState, seat: Seat, up: boolean, ev: GameEvent[]) {
  const card = draw(g);
  seat.hole.push(card);
  seat.up.push(up);
  ev.push({ t: 'deal', seat: seat.id, card, index: seat.hole.length - 1, up });
}

/** Fixed-limit bet unit for a betting round. */
export function betUnit(g: GameState): number {
  const v = variantOf(g);
  const big = v.family === 'stud' ? g.street >= 2 : g.street >= 2;
  return big ? g.stakes.bb * 2 : g.stakes.bb;
}

export function startHand(g: GameState): GameEvent[] {
  if (g.phase !== 'idle' && g.phase !== 'done') throw new Error(`Cannot deal during ${g.phase}`);
  const v = variantOf(g);
  const ev: GameEvent[] = [];
  const alive = g.seats.filter((s) => !s.out && s.stack > 0);
  if (alive.length < 2) throw new Error('Need two players with chips');
  g.handNo++;
  if (g.nextStakes) {
    g.stakes = g.nextStakes;
    g.grain = grainOf(g.stakes);
    delete g.nextStakes;
  }
  if (g.mode === 'tournament' && !g.manual) {
    const lvl = Math.floor((g.handNo - 1) / g.handsPerLevel);
    if (lvl !== g.level) ev.push({ t: 'level', level: lvl });
    g.level = lvl;
    g.stakes = levelAt(lvl);
  }
  const rng = new Rng(g.rng);
  g.deck = g.manual ? [] : rng.shuffle(newDeck(v.deck));
  g.rng = rng.s;
  g.muck = [];
  g.board = [];
  g.log = [];
  g.results = [];
  g.street = 0;
  g.raises = 0;
  for (const s of g.seats) {
    Object.assign(s, { hole: [], up: [], folded: s.out || s.stack === 0, allIn: false, bet: 0, total: 0, acted: false, faced: 0, last: '', drew: -1, startStack: s.stack });
  }
  const chosen = g.nextButton;
  delete g.nextButton;
  g.button = chosen !== undefined && !g.seats[chosen]!.folded ? chosen : next(g, chosen ?? g.button, (s) => !s.folded);
  ev.unshift({ t: 'hand', handNo: g.handNo, button: g.button });
  const { sb, bb, ante } = g.stakes;
  const post = (s: Seat, amount: number, kind: 'ante' | 'blind' | 'bring-in') => {
    const a = pay(s, amount);
    ev.push({ t: 'post', seat: s.id, amount: a, kind });
  };
  const anteAmount = g.manual ? ante : v.family === 'stud' ? Math.max(1, Math.round(bb / 5)) : v.id === 'short' ? Math.max(1, Math.round(bb / 2)) : ante;
  if (anteAmount > 0) {
    for (const s of g.seats) if (!s.folded) {
      post(s, anteAmount, 'ante');
      s.bet = 0; // antes are dead money, not part of the betting round
    }
  }
  const order: Seat[] = [];
  for (let i = 0, p = g.button; i < alive.length; i++) {
    p = next(g, p, (s) => !s.folded);
    order.push(g.seats[p]!);
  }
  if (v.family === 'stud') {
    for (const up of [false, false, true]) for (const s of order) deal(g, s, up, ev);
    // Lowest up card brings it in; in razz the highest does. Suits break ties.
    const key = (s: Seat) => {
      const c = s.hole[2]!;
      return v.rank === 'a5' ? -(((rankOf(c) + 1) % 13) * 4 + suitOf(c)) : rankOf(c) * 4 + suitOf(c);
    };
    const b = order.filter((s) => !s.allIn).sort((x, y) => key(x) - key(y))[0];
    g.raiseSize = bb;
    if (b) {
      const bring = Math.max(1, Math.round(bb / 2.5));
      post(b, bring, 'bring-in');
      b.acted = true;
      b.faced = bring;
      b.last = 'Bring-in';
      g.currentBet = bring;
      g.toAct = b.id;
    } else {
      g.currentBet = 0;
      g.toAct = order[0]!.id;
    }
  } else {
    if (v.id === 'short') {
      post(g.seats[g.button]!, bb, 'blind');
      g.seats[g.button]!.last = 'Blind';
      g.toAct = g.button;
    } else {
      const headsUp = alive.length === 2;
      const small = headsUp ? g.seats[g.button]! : order[0]!;
      const bigS = headsUp ? order[0]! : order[1]!;
      post(small, sb, 'blind');
      post(bigS, bb, 'blind');
      small.last = 'Small blind';
      bigS.last = 'Big blind';
      g.toAct = bigS.id;
    }
    g.currentBet = bb;
    g.raiseSize = bb;
    g.raises = 1;
    for (let i = 0; i < v.hole; i++) for (const s of order) deal(g, s, false, ev);
  }
  g.phase = 'bet';
  proceed(g, ev);
  return ev;
}

function needsAction(g: GameState, s: Seat): boolean {
  if (!canAct(s)) return false;
  if (s.bet < g.currentBet) return true;
  if (s.acted) return false;
  // Nobody left to bet against: skip pointless checks.
  return g.seats.some((o) => o !== s && canAct(o)) || s.bet < g.currentBet;
}

/** Move to the next decision, dealing streets and settling the hand as needed. */
function proceed(g: GameState, ev: GameEvent[]) {
  for (;;) {
    if (g.phase === 'bet') {
      if (live(g).length === 1) return finish(g, ev);
      const n = next(g, g.toAct, (s) => needsAction(g, s));
      if (n >= 0) {
        g.toAct = n;
        return;
      }
      closeBetting(g, ev);
      const v = variantOf(g);
      if (g.street === v.streets.length - 1) return finish(g, ev);
      g.street++;
      ev.push({ t: 'street', index: g.street, name: v.streets[g.street]! });
      if (v.family === 'draw') {
        g.phase = 'draw';
        for (const s of g.seats) s.drew = -1;
        g.toAct = next(g, g.button, (s) => !s.folded && !s.out);
        return;
      }
      if (v.family === 'community') {
        if (g.manual) {
          g.phase = 'cards';
          g.toAct = -1;
          return;
        }
        const k = g.street === 1 ? 3 : 1;
        const from = g.board.length;
        for (let i = 0; i < k; i++) g.board.push(draw(g));
        ev.push({ t: 'board', cards: g.board.slice(from), from });
        g.toAct = g.button;
      } else {
        const up = g.street < 4;
        for (let i = 0, p = g.button; i < live(g).length; i++) {
          p = next(g, p, (s) => !s.folded && !s.out);
          deal(g, g.seats[p]!, up, ev);
        }
        const first = studLeader(g);
        g.toAct = (first - 1 + g.seats.length) % g.seats.length;
      }
    } else {
      // Draw phase: everyone still in the hand draws, all-in players included.
      const n = next(g, g.toAct, (s) => !s.folded && !s.out && s.drew < 0);
      if (n >= 0) {
        g.toAct = n;
        return;
      }
      g.phase = 'bet';
      g.toAct = g.button;
    }
  }
}

/** From fourth street the best (or, in razz, lowest) hand showing acts first. */
export function studLeader(g: GameState): number {
  const v = variantOf(g);
  let best = -1;
  let who = -1;
  for (let i = 1; i <= g.seats.length; i++) {
    const s = g.seats[(g.button + i) % g.seats.length]!;
    if (s.folded || s.out) continue;
    const up = s.hole.filter((_, k) => s.up[k]);
    let score: number;
    if (v.rank === 'a5') score = evalA5(up);
    else {
      score = evalHigh(up);
    }
    if (score > best) {
      best = score;
      who = s.id;
    }
  }
  return who;
}

function closeBetting(g: GameState, ev: GameEvent[]) {
  refundUncalled(g, ev);
  if (g.seats.some((s) => s.bet > 0)) ev.push({ t: 'collect' });
  for (const s of g.seats) {
    s.bet = 0;
    s.acted = false;
    s.faced = 0;
    if (!s.folded && !s.allIn) s.last = '';
  }
  g.currentBet = 0;
  g.raises = 0;
  g.raiseSize = g.stakes.bb;
}

function refundUncalled(g: GameState, ev: GameEvent[]) {
  const sorted = [...g.seats].sort((a, b) => b.bet - a.bet);
  const extra = sorted[0]!.bet - (sorted[1]?.bet ?? 0);
  if (extra > 0) {
    const s = sorted[0]!;
    s.bet -= extra;
    s.total -= extra;
    s.stack += extra;
    s.allIn = s.stack === 0;
    ev.push({ t: 'refund', seat: s.id, amount: extra });
  }
}

export interface Legal {
  seat: number;
  phase: 'bet' | 'draw';
  toCall: number;
  canCheck: boolean;
  canRaise: boolean;
  /** Smallest and largest totals this player may raise to. */
  minTo: number;
  maxTo: number;
  fixed: boolean;
  pot: number;
}

export function legal(g: GameState): Legal {
  const s = g.seats[g.toAct]!;
  const v = variantOf(g);
  const pot = potTotal(g);
  if (g.phase !== 'bet') return { seat: g.toAct, phase: 'draw', toCall: 0, canCheck: false, canRaise: false, minTo: 0, maxTo: 0, fixed: false, pot };
  const owe = g.currentBet - s.bet;
  const toCall = Math.min(owe, s.stack);
  const all = s.bet + s.stack;
  let minTo: number;
  let maxTo: number;
  if (v.structure === 'FL') {
    const unit = betUnit(g);
    // Completing a stud bring-in raises to one full bet rather than on top of it.
    const target = v.family === 'stud' && g.street === 0 && g.currentBet < unit ? unit : g.currentBet + unit;
    minTo = maxTo = Math.min(target, all);
  } else {
    minTo = Math.min(g.currentBet + Math.max(g.raiseSize, g.stakes.bb), all);
    maxTo = v.structure === 'PL' ? Math.min(all, g.currentBet + pot + owe) : all;
    minTo = Math.min(minTo, maxTo);
  }
  const reopened = !s.acted || g.currentBet - s.faced >= g.raiseSize;
  const opponents = g.seats.some((o) => o.id !== s.id && canAct(o));
  const capped = v.structure === 'FL' && g.raises >= 4;
  return { seat: s.id, phase: 'bet', toCall, canCheck: owe <= 0, canRaise: all > g.currentBet && reopened && opponents && !capped, minTo, maxTo, fixed: v.structure === 'FL', pot };
}

/** Apply an action for the player whose turn it is. Throws on anything illegal. */
export function act(g: GameState, a: Action): GameEvent[] {
  if (g.phase !== 'bet' && g.phase !== 'draw') throw new Error('No action expected');
  const s = g.seats[g.toAct]!;
  const L = legal(g);
  const ev: GameEvent[] = [];
  const entry: LogEntry = {
    seat: s.id, street: g.street, type: a.type, toCall: L.toCall, pot: L.pot, amount: 0, allIn: false, board: g.board.length, cards: s.hole.length, raises: g.raises,
  };
  if (g.phase === 'draw') {
    if (a.type !== 'draw') throw new Error('Draw or stand pat');
    const idx = [...new Set(a.discard ?? [])].sort((x, y) => x - y);
    if (idx.some((i) => !Number.isInteger(i) || i < 0 || i >= s.hole.length)) throw new Error('Bad discard');
    s.drew = idx.length;
    entry.drew = idx.length;
    g.log.push(entry);
    ev.push({ t: 'discard', seat: s.id, indexes: idx });
    const thrown = idx.map((i) => s.hole[i]!);
    for (const i of idx) {
      const card = draw(g);
      s.hole[i] = card;
      ev.push({ t: 'deal', seat: s.id, card, index: i, up: false });
    }
    g.muck.push(...thrown);
    s.last = idx.length ? `Drew ${idx.length}` : 'Stood pat';
    proceed(g, ev);
    return ev;
  }
  const opening = g.currentBet === 0;
  switch (a.type) {
    case 'fold':
      s.folded = true;
      s.last = 'Fold';
      g.muck.push(...s.hole);
      break;
    case 'check':
      if (!L.canCheck) throw new Error('Cannot check facing a bet');
      s.last = 'Check';
      break;
    case 'call':
      if (L.toCall <= 0) throw new Error('Nothing to call');
      entry.amount = pay(s, L.toCall);
      s.last = s.allIn ? 'All in' : 'Call';
      break;
    case 'raise': {
      const to = a.to ?? L.minTo;
      if (!L.canRaise) throw new Error('Raising is closed');
      if (!Number.isInteger(to) || to < L.minTo || to > L.maxTo) throw new Error(`Raise must be ${L.minTo}–${L.maxTo}`);
      const size = to - g.currentBet;
      entry.amount = pay(s, to - s.bet);
      // A short all-in does not reset the raise size, so it does not reopen the betting.
      const bring = L.fixed && g.currentBet > 0 && g.currentBet < betUnit(g);
      if (size >= g.raiseSize || bring) g.raiseSize = L.fixed ? betUnit(g) : size;
      g.currentBet = to;
      g.raises++;
      s.last = s.allIn ? 'All in' : opening ? 'Bet' : 'Raise';
      break;
    }
    default:
      throw new Error('Unknown action');
  }
  s.acted = true;
  s.faced = g.currentBet;
  entry.allIn = s.allIn;
  g.log.push(entry);
  ev.push({ t: 'action', seat: s.id, type: a.type, amount: entry.amount, to: s.bet, allIn: s.allIn, opening });
  proceed(g, ev);
  return ev;
}

/** Split contributions into a main pot and side pots. */
export function sidePots(seats: Pick<Seat, 'id' | 'total' | 'folded'>[]): { amount: number; eligible: number[] }[] {
  const levels = [...new Set(seats.filter((s) => !s.folded && s.total > 0).map((s) => s.total))].sort((a, b) => a - b);
  const pots: { amount: number; eligible: number[] }[] = [];
  let prev = 0;
  for (const lvl of levels) {
    let amount = 0;
    for (const s of seats) amount += Math.max(0, Math.min(s.total, lvl) - prev);
    pots.push({ amount, eligible: seats.filter((s) => !s.folded && s.total >= lvl).map((s) => s.id) });
    prev = lvl;
  }
  // Folded chips above the last live level stay in the final pot.
  const over = seats.reduce((a, s) => a + Math.max(0, s.total - prev), 0);
  if (over > 0 && pots.length) pots[pots.length - 1]!.amount += over;
  return pots;
}

// --- A real table ----------------------------------------------------------------------------

/** How many cards the dealer puts out next. */
export const boardNeeds = (g: GameState) => (g.phase === 'cards' ? (g.street === 1 ? 3 : 1) : 0);

/** Every card already accounted for, optionally leaving out one player's own. */
export function knownCards(g: GameState, except = -1): Card[] {
  return [...g.board, ...g.seats.filter((s) => s.id !== except).flatMap((s) => s.hole)].filter((c) => c >= 0);
}

function checkCards(g: GameState, cards: Card[], n: number, taken: Card[]) {
  const deck = newDeck(variantOf(g).deck);
  if (cards.length !== n) throw new Error(`Pick ${n} cards`);
  if (new Set(cards).size !== n || cards.some((c) => !deck.includes(c))) throw new Error('Bad card');
  if (cards.some((c) => taken.includes(c))) throw new Error('That card is already out');
}

/** The dealer has put out the flop, turn or river. */
export function dealBoard(g: GameState, cards: Card[]): GameEvent[] {
  if (g.phase !== 'cards') throw new Error('No cards due');
  checkCards(g, cards, boardNeeds(g), knownCards(g));
  const from = g.board.length;
  g.board.push(...cards);
  const ev: GameEvent[] = [{ t: 'board', cards: [...cards], from }];
  g.phase = 'bet';
  g.toAct = g.button;
  proceed(g, ev);
  return ev;
}

/** Tell the app which cards a player holds. */
export function setHole(g: GameState, seat: number, cards: Card[]) {
  if (!g.manual) throw new Error('Cards are dealt by the app');
  checkCards(g, cards, variantOf(g).hole, knownCards(g, seat));
  g.seats[seat]!.hole = [...cards];
}

export interface Showdown {
  /** Hands turned over. */
  shown: Record<number, Card[]>;
  /** Players who gave up their hand without showing. */
  mucked: number[];
  /** Who took each pot, when nobody wants to enter the cards. */
  won?: ({ hi: number[]; lo: number[] } | null)[];
}

/** Settle a showdown from what people showed, or simply from who won. */
export function settle(g: GameState, s: Showdown): GameEvent[] {
  if (g.phase !== 'show') throw new Error('No showdown');
  const v = variantOf(g);
  const seen: Card[] = knownCards(g);
  for (const [id, cards] of Object.entries(s.shown)) {
    const seat = g.seats[Number(id)];
    if (!seat || seat.folded || seat.out) throw new Error('Only players still in the hand can show');
    const own = seat.hole;
    checkCards(g, cards, v.hole, seen.filter((c) => !own.includes(c)));
    seen.push(...cards);
  }
  const hands = new Map<number, Card[]>();
  for (const p of live(g)) {
    const cards = s.shown[p.id] ?? p.hole;
    if (!s.mucked.includes(p.id) && cards.length && cards.every((c) => c >= 0)) hands.set(p.id, cards);
  }
  sidePots(g.seats).forEach((pot, i) => {
    const w = s.won?.[i];
    if (w) {
      if (!w.hi.length || [...w.hi, ...w.lo].some((id) => !pot.eligible.includes(id))) throw new Error('Pick who won the pot');
      return;
    }
    const left = pot.eligible.filter((id) => !s.mucked.includes(id));
    if (pot.eligible.length > 1 && !left.length) throw new Error('Someone has to win the pot');
    const blank = left.length > 1 ? left.find((id) => !hands.has(id)) : undefined;
    if (blank !== undefined) throw new Error(`Add ${blank === g.hero ? 'your' : `${g.seats[blank]!.name}’s`} cards, or say who won`);
  });
  const ev: GameEvent[] = [];
  const val = new Map(live(g).map((p) => [p.id, { hi: s.mucked.includes(p.id) ? 0 : 1, lo: -1 }]));
  for (const [id, cards] of hands) {
    const p = g.seats[id]!;
    p.hole = [...cards];
    p.up = p.hole.map(() => true);
    val.set(id, handValue(v, p.hole, g.board));
    ev.push({ t: 'show', seat: id });
  }
  award(g, ev, val, s.won);
  return ev;
}

function finish(g: GameState, ev: GameEvent[]) {
  const v = variantOf(g);
  refundUncalled(g, ev);
  if (g.seats.some((s) => s.bet > 0)) ev.push({ t: 'collect' });
  for (const s of g.seats) s.bet = 0;
  const players = live(g);
  const contested = players.length > 1;
  if (contested && g.manual) {
    g.phase = 'show';
    g.toAct = -1;
    g.currentBet = 0;
    return;
  }
  if (contested) for (const s of players) {
    s.up = s.hole.map(() => true);
    ev.push({ t: 'show', seat: s.id });
  }
  const val = new Map(players.map((s) => [s.id, contested ? handValue(v, s.hole, g.board) : { hi: 1, lo: -1 }]));
  award(g, ev, val);
}

function award(g: GameState, ev: GameEvent[], val: Map<number, { hi: number; lo: number }>, won?: Showdown['won']) {
  const v = variantOf(g);
  const fromButton = (id: number) => (id - g.button - 1 + g.seats.length * 2) % g.seats.length;
  sidePots(g.seats).forEach((pot, pi) => {
    const res: PotResult = { ...pot, winners: [] };
    const best = (k: 'hi' | 'lo') => {
      const top = Math.max(...pot.eligible.map((id) => val.get(id)![k]));
      return top < 0 ? [] : pot.eligible.filter((id) => val.get(id)![k] === top).sort((a, b) => fromButton(a) - fromButton(b));
    };
    const said = won?.[pi];
    const lows = !v.hiLo ? [] : said ? said.lo : best('lo');
    const lowHalf = lows.length ? Math.floor(pot.amount / 2) : 0; // odd chip goes to the high hand
    const share = (ids: number[], amount: number, half: 'all' | 'high' | 'low') => {
      const each = Math.floor(amount / ids.length);
      let odd = amount - each * ids.length;
      for (const id of ids) {
        const a = each + (odd-- > 0 ? 1 : 0);
        if (a === 0) continue;
        g.seats[id]!.stack += a;
        res.winners.push({ seat: id, amount: a, half });
        ev.push({ t: 'win', seat: id, amount: a, pot: pi, half });
      }
    };
    share(said ? said.hi : best('hi'), pot.amount - lowHalf, lows.length ? 'high' : 'all');
    if (lows.length) share(lows, lowHalf, 'low');
    g.results.push(res);
  });
  g.phase = 'done';
  g.toAct = -1;
  g.currentBet = 0;
  if (g.mode === 'tournament') {
    const busted = g.seats.filter((s) => !s.out && s.stack === 0).sort((a, b) => a.startStack - b.startStack);
    for (const s of busted) {
      // Knocked out on the same hand: the bigger starting stack finishes higher.
      s.place = g.seats.filter((x) => !x.out).length;
      s.out = true;
      ev.push({ t: 'bust', seat: s.id, place: s.place });
    }
    const left = g.seats.filter((s) => !s.out);
    if (left.length === 1) {
      left[0]!.place = 1;
      g.phase = 'over';
    }
  }
  ev.push({ t: 'end' });
}

/** Someone sits down between hands, to the left of `after`. Seats are renumbered to stay in table order. */
export function addSeat(g: GameState, after: number, p: { name: string; avatar: string; stack: number }) {
  if (g.phase !== 'done' && g.phase !== 'idle') throw new Error('Wait for the hand to finish');
  const at = after + 1;
  g.seats.splice(at, 0, {
    id: at, name: p.name, avatar: p.avatar, bot: null, stack: p.stack, startStack: p.stack, hole: [], up: [], folded: true, allIn: false, out: false,
    bet: 0, total: 0, acted: false, faced: 0, last: '', drew: -1, place: 0, bought: p.stack,
  });
  g.seats.forEach((s, i) => (s.id = i));
  if (g.hero >= at) g.hero++;
  if (g.button >= at) g.button++;
  if (g.nextButton !== undefined && g.nextButton >= at) g.nextButton++;
}

/** Cash game: bots reload to a full stack; the human tops up only when asked. */
export function reload(g: GameState, seat: number, target = g.startingStack): number {
  const s = g.seats[seat]!;
  if (g.mode !== 'cash' || (g.phase !== 'done' && g.phase !== 'idle')) return 0;
  const add = Math.max(0, target - s.stack);
  s.stack += add;
  s.bought += add;
  return add;
}

/**
 * What one player is allowed to know. Every bot, hint and percentage is computed from this,
 * so nothing in the app can peek: other players' hidden cards become -1 and the deck is gone.
 */
export function viewFor(g: GameState, seat: number): GameState {
  return {
    ...g,
    board: [...g.board],
    deck: [],
    muck: [],
    rng: [0, 0, 0, 0],
    log: g.log.map((l) => ({ ...l })),
    results: [],
    seats: g.seats.map((s) => ({ ...s, hole: s.hole.map((c, i) => (s.id === seat || s.up[i] ? c : -1)), up: [...s.up] })),
  };
}
