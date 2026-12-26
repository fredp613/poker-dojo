import type { Analysis } from '../core/ai/analysis';
import { judge } from '../core/ai/analysis';
import { DIFFICULTIES } from '../core/ai/bot';
import { cardToString } from '../core/cards';
import { type Action, type GameState, type Mode, newGame } from '../core/engine';
import { COACHES, type Coach } from '../core/coaches';
import { gameScore, rateCash, rateTournament } from '../core/rating';
import type { Mind } from '../core/mind';
import type { Replay } from '../core/replay';
import type { Rng } from '../core/rng';
import { describeHand, type VariantId, VARIANTS } from '../core/variants';
import type { DecisionRecord, Hand, Profile, Session } from '../db/schema';
import type { DesignId, ViewId } from '../table/looks';
import { OPPONENTS } from './opponents';

export interface Setup {
  variant: VariantId;
  mode: Mode;
  players: number;
  level: number;
  /** Hands per blind level (tournaments). */
  pace: number;
  /** Starting stack in big blinds (cash). */
  depth: number;
}
export const DEFAULT_SETUP: Setup = { variant: 'nlhe', mode: 'tournament', players: 6, level: 2, pace: 8, depth: 100 };

/** Everything about a game in progress that is not on the table itself. */
export interface Meta {
  id: string;
  startedAt: number;
  level: number;
  decisions: number;
  hints: number;
  /** Highest amount of standing help used, 0–1. */
  help: number;
  accSum: number;
  accN: number;
  lossBb: number;
  grades: Record<string, number>;
  hands: number;
}
export interface SavedGame {
  v: 1;
  g: GameState;
  meta: Meta;
  /** Number of the last hand already recorded, so a reload never counts it twice. */
  closed?: number;
  /** The current hand so far: enough to replay it, and the grades already worked out. */
  replay?: Replay;
  records?: DecisionRecord[];
  /** Camera and table design picked during this game, when different from the default. */
  look?: { view: ViewId; design: DesignId };
  /** How everyone feels, by seat. */
  minds?: Mind[];
  /** The hand in which you last said something to each seat. */
  spoken?: Record<number, number>;
  /** A real table that should not change your rating. */
  unranked?: boolean;
}

const uid = () => crypto.randomUUID();

export function createGame(s: Setup, me: string, rng?: Rng): SavedGame {
  const cast = [...OPPONENTS];
  for (let i = cast.length - 1; i > 0; i--) {
    const j = rng ? rng.int(i + 1) : Math.floor(Math.random() * (i + 1));
    [cast[i], cast[j]] = [cast[j]!, cast[i]!];
  }
  const stakes = { sb: 5, bb: 10, ante: 0 };
  const g = newGame({
    variant: s.variant, mode: s.mode, handsPerLevel: s.pace, rng,
    ...(s.mode === 'cash' ? { stakes, startingStack: stakes.bb * s.depth } : {}),
    players: [{ name: me, avatar: 'you', bot: null }, ...cast.slice(0, s.players - 1).map((o) => ({ name: o.name, avatar: o.id, bot: { level: s.level, style: o.style } }))],
  });
  return { v: 1, g, meta: { id: uid(), startedAt: Date.now(), level: s.level, decisions: 0, hints: 0, help: 0, accSum: 0, accN: 0, lossBb: 0, grades: {}, hands: 0 } };
}

export interface LiveSetup {
  variant: VariantId;
  mode: Mode;
  sb: number;
  bb: number;
  ante: number;
  /** You first, then everyone clockwise from your left. Amounts are in dollars, or in chips for a tournament. */
  players: { name: string; stack: number }[];
  button: number;
  /** How strong the others are, 1–5. Your rating is measured against this. */
  level: number;
  ranked: boolean;
}
export const REAL_GAMES: VariantId[] = ['nlhe', 'plo', 'plo8', 'short', 'lhe', 'plo5'];
export const MAX_SEATS = 9;
export const DEFAULT_LIVE: LiveSetup = {
  variant: 'nlhe', mode: 'cash', sb: 1, bb: 2, ante: 0, button: 0, level: 2, ranked: true,
  players: [{ name: '', stack: 200 }, { name: '', stack: 200 }, { name: '', stack: 200 }, { name: '', stack: 200 }],
};
/** Real players borrow a portrait nobody else at the table has. */
export const freeFace = (used: string[]) => (OPPONENTS.find((o) => !used.includes(o.id)) ?? OPPONENTS[0]!).id;

export function createLive(s: LiveSetup, me: string): SavedGame {
  const cents = s.mode === 'cash';
  const k = (x: number) => Math.round(cents ? x * 100 : x);
  const used: string[] = [];
  const g = newGame({
    variant: s.variant, mode: s.mode, stakes: { sb: k(s.sb), bb: k(s.bb), ante: k(s.ante) }, startingStack: k(s.players[0]!.stack), manual: { button: s.button, cents },
    players: s.players.map((p, i) => {
      const avatar = i === 0 ? 'you' : freeFace(used);
      used.push(avatar);
      return { name: p.name.trim() || (i === 0 ? me : `Player ${i + 1}`), avatar, bot: null, stack: k(p.stack) };
    }),
  });
  return { v: 1, g, unranked: !s.ranked, meta: { id: uid(), startedAt: Date.now(), level: s.level, decisions: 0, hints: 0, help: 0, accSum: 0, accN: 0, lossBb: 0, grades: {}, hands: 0 } };
}

/** Saved games come back from storage, so check the shape before trusting it. */
export function readLive(x: unknown): SavedGame | null {
  const s = x as SavedGame | null;
  return s && s.v === 1 && s.g?.v === 1 && s.g.manual && s.g.variant in VARIANTS && Array.isArray(s.g.seats) && !!s.g.seats[s.g.hero] ? s : null;
}

export function readSave(x: unknown): SavedGame | null {
  const s = x as SavedGame | null;
  if (!s || s.v !== 1 || s.g?.v !== 1 || !(s.g.variant in VARIANTS) || !Array.isArray(s.g.seats) || s.g.phase === 'over') return null;
  const me = s.g.seats[s.g.hero];
  return me && !me.out ? s : null;
}

export function gradeDecision(a: Analysis, did: Action, bb: number, n?: number): DecisionRecord {
  const j = judge(a, did);
  const near = a.lines[j.chosen]!;
  const raised = did.type === 'raise' && near.action.type === 'raise' ? near : null;
  return {
    street: a.street, board: a.board, did: raised && raised.action.to !== did.to ? `${/^Bet/.test(raised.label) ? 'Bet' : 'Raise to'} ${did.to}` : a.lines[j.chosen]!.label,
    best: a.lines[a.best]!.label, grade: j.grade, lossBb: Math.round((j.loss / bb) * 100) / 100, accuracy: j.accuracy, equity: a.equity, n, need: a.need, chose: a.lines[j.chosen]!.label,
    lines: [...a.lines].sort((x, y) => y.ev - x.ev).slice(0, 5).map((l) => ({ label: l.label, ev: Math.round((l.ev / bb) * 100) / 100, freq: Math.round(l.freq * 100) / 100 })),
  };
}

/** Called once a hand is finished: updates the running totals and builds the row to store. */
export function closeHand(s: SavedGame, decisions: DecisionRecord[], bb: number): Omit<Hand, 'userId'> {
  const { g, meta } = s;
  const me = g.seats[g.hero]!;
  const mine = g.log.filter((e) => e.seat === g.hero);
  const first = mine.filter((e) => e.street === 0);
  const won = g.results.reduce((a, p) => a + p.winners.filter((w) => w.seat === g.hero).reduce((b, w) => b + w.amount, 0), 0);
  const net = won - me.total;
  const showdown = !me.folded && g.seats.filter((x) => x.total > 0 && !x.folded).length > 1;
  meta.hands++;
  for (const d of decisions) {
    meta.accSum += d.accuracy;
    meta.accN++;
    meta.lossBb += d.lossBb;
    meta.grades[d.grade] = (meta.grades[d.grade] ?? 0) + 1;
  }
  return {
    id: uid(), sessionId: meta.id, variant: g.variant, mode: g.mode, playedAt: Date.now(), netBb: Math.round((net / bb) * 100) / 100,
    vpip: first.some((e) => e.type === 'call' || e.type === 'raise'), pfr: first.some((e) => e.type === 'raise'),
    bets: mine.filter((e) => e.type === 'raise').length, calls: mine.filter((e) => e.type === 'call').length,
    showdown, won: won > 0, accuracy: decisions.length ? decisions.reduce((a, d) => a + d.accuracy, 0) / decisions.length : null,
    evLossBb: decisions.reduce((a, d) => a + d.lossBb, 0),
    detail: { no: g.handNo, hole: me.hole.filter((c) => c >= 0).map(cardToString).join(' '), board: g.board.map(cardToString).join(' '), result: resultText(g), decisions, replay: s.replay },
  };
}

export function resultText(g: GameState): string {
  const v = VARIANTS[g.variant];
  const contested = g.seats.filter((s) => s.total > 0 && !s.folded).length > 1;
  const names = [...new Set(g.results.flatMap((p) => p.winners.map((w) => w.seat)))];
  return names.map((id) => {
    const s = g.seats[id]!;
    const amount = g.results.reduce((a, p) => a + p.winners.filter((w) => w.seat === id).reduce((b, w) => b + w.amount, 0), 0);
    const who = id === g.hero ? 'You win' : `${s.name} wins`;
    return `${who} ${money(g, amount)}${contested && s.hole.every((c) => c >= 0) && s.up.every(Boolean) ? ` with ${lower(describeHand(v, s.hole, g.board))}` : ''}`;
  }).join('. ');
}
/** "Pair of nines" reads better mid-sentence as "pair of nines", but "T-9-7-5-4 low" must keep its T. */
const lower = (s: string) => (/^[A-Z][a-z]/.test(s) ? s[0]!.toLowerCase() + s.slice(1) : s);

export const money = (g: { mode: Mode; cents?: true }, n: number) => {
  if (g.mode !== 'cash') return n.toLocaleString('en-CA');
  const x = Math.abs(g.cents ? n / 100 : n);
  return `${n < 0 ? '-' : ''}$${x.toLocaleString('en-CA', x % 1 ? { minimumFractionDigits: 2, maximumFractionDigits: 2 } : undefined)}`;
};

export interface Ending {
  session: Omit<Session, 'userId'>;
  profile: Partial<Profile>;
  delta: number;
  unlocked: Coach[];
}

/** Rate and score a finished game. */
export function closeGame(s: SavedGame, p: Profile): Ending {
  const { g, meta } = s;
  const me = g.seats[g.hero]!;
  const foes = g.seats.filter((x) => x.id !== g.hero);
  const rating = DIFFICULTIES[meta.level - 1]!.rating;
  const assist = Math.min(1, meta.help + (meta.decisions ? meta.hints / meta.decisions : 0));
  const accuracy = meta.accN ? meta.accSum / meta.accN : 0;
  const tournament = g.mode === 'tournament';
  // Leaving early finishes you behind everyone still playing.
  const place = tournament ? me.place || g.seats.filter((x) => !x.out).length : null;
  const net = tournament ? 0 : me.stack - me.bought;
  const netBb = Math.round((net / g.stakes.bb) * 10) / 10;
  const now = tournament ? p.tournamentRating : p.cashRating;
  const r = s.unranked ? { before: now, after: now, delta: 0 } : tournament
    ? rateTournament(p.tournamentRating, p.tournamentGames, place!, foes.map((f) => ({ rating, place: f.out && f.place > place! ? f.place : 0 })), assist)
    : rateCash(p.cashRating, p.cashGames, netBb, meta.hands, foes.map(() => rating), assist);
  const result = tournament ? 1 - (place! - 1) / (g.seats.length - 1) : 0.5 + 0.5 * Math.tanh(netBb / (9 * Math.sqrt(Math.max(1, meta.hands))));
  const played = s.unranked ? 0 : 1;
  const peak = Math.max(p.peakRating, r.after);
  return {
    session: {
      id: meta.id, variant: g.variant, mode: g.mode, level: meta.level, players: g.seats.length, startedAt: meta.startedAt, endedAt: Date.now(), hands: meta.hands,
      place, netBb, accuracy: Math.round(accuracy * 10) / 10, score: meta.accN ? gameScore(accuracy, result) : 0, ratingBefore: r.before, ratingAfter: r.after, assist,
    },
    profile: tournament
      ? { tournamentRating: r.after, tournamentGames: p.tournamentGames + played, peakRating: peak }
      : { cashRating: r.after, cashGames: p.cashGames + played, peakRating: peak },
    delta: r.delta,
    unlocked: COACHES.filter((c) => c.unlock > p.peakRating && c.unlock <= peak),
  };
}
