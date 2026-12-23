/**
 * How the players feel, and how it leaks into their game.
 *
 * Three layers that change at three speeds, after ALMA (Gebhard, 2005): personality (years),
 * mood (this game) and reactions to events (this hand). Personality is the Big Five, turned into a
 * resting mood with Mehrabian's (1996) pleasure, arousal, dominance weights. What sets people off
 * follows poker research on tilt (Palomäki and others, 2014): sensitivity to losses drives it, bad
 * beats are worst, and experience protects.
 *
 * Pure and seeded like the rest of core, and stored as plain JSON.
 */
import { hiValue, variantOf } from './ai/shared';
import type { GameState } from './engine';
import type { Rng } from './rng';

/** Big Five, each from -1 to 1. `n` is how easily someone is upset. */
export interface Traits {
  o: number;
  c: number;
  e: number;
  a: number;
  n: number;
}

export const METERS = ['spirits', 'composure', 'confidence', 'energy', 'focus', 'patience'] as const;
export type Meter = (typeof METERS)[number];
export type Meters = Record<Meter, number>;
export const METER_INFO: Record<Meter, { name: string; low: string; high: string }> = {
  spirits: { name: 'Spirits', low: 'Down', high: 'Happy' },
  composure: { name: 'Composure', low: 'On tilt', high: 'Ice cold' },
  confidence: { name: 'Confidence', low: 'Doubtful', high: 'Fearless' },
  energy: { name: 'Energy', low: 'Worn out', high: 'Wide awake' },
  focus: { name: 'Focus', low: 'Distracted', high: 'Locked in' },
  patience: { name: 'Patience', low: 'Itching to play', high: 'Can wait all night' },
};

export const MOODS = ['calm', 'focused', 'happy', 'talkative', 'sad', 'angry', 'nervous', 'frustrated', 'fidgety', 'tired', 'strange'] as const;
export type Mood = (typeof MOODS)[number];

/** Kept between games, one per player per account. */
export interface Character {
  v: 1;
  id: string;
  traits: Traits;
  /** Experience. More of it means steadier nerves. */
  xp: number;
  games: number;
  wins: number;
  hands: number;
  /** Largest pot won, in big blinds. */
  bestPot: number;
}

/** Kept with the game in progress. */
export interface Mind {
  meters: Meters;
  mood: Mood;
  /** Hands folded in a row before putting money in. */
  cold: number;
  /** Drifts at random; pushes people with open minds into odd moods. */
  quirk: number;
}

const clamp = (x: number, lo = 0, hi = 100) => Math.max(lo, Math.min(hi, x));
const unit = (x: number) => clamp(x, 0, 1);
/** 0–100 to -1–1. */
const c1 = (x: number) => (x - 50) / 50;

export const newCharacter = (id: string, traits: Traits): Character => ({ v: 1, id, traits, xp: 0, games: 0, wins: 0, hands: 0, bestPot: 0 });

/** Stored characters come back as JSON, so check them before use. */
export function readCharacter(x: unknown): Character | null {
  const c = x as Character | null;
  const num = (n: unknown, lo: number, hi: number) => typeof n === 'number' && n >= lo && n <= hi;
  if (!c || c.v !== 1 || typeof c.id !== 'string' || c.id.length > 20 || !c.traits) return null;
  const { o, c: k, e, a, n } = c.traits;
  if (![o, k, e, a, n].every((t) => num(t, -1, 1)) || ![c.xp, c.games, c.wins, c.hands, c.bestPot].every((t) => num(t, 0, 1e9))) return null;
  return { v: 1, id: c.id, traits: { o, c: k, e, a, n }, xp: c.xp, games: c.games, wins: c.wins, hands: c.hands, bestPot: c.bestPot };
}

// --- Growth ----------------------------------------------------------------------------
export const RANKS_XP = [
  { name: 'Rookie', xp: 0 }, { name: 'Regular', xp: 120 }, { name: 'Grinder', xp: 400 }, { name: 'Pro', xp: 1000 }, { name: 'Legend', xp: 2400 },
] as const;
export function standing(xp: number) {
  const i = RANKS_XP.findLastIndex((r) => xp >= r.xp);
  const next = RANKS_XP[i + 1];
  return { rank: i + 1, name: RANKS_XP[i]!.name, next: next?.name ?? null, toGo: next ? next.xp - xp : 0, share: next ? (xp - RANKS_XP[i]!.xp) / (next.xp - RANKS_XP[i]!.xp) : 1 };
}
/** 0 for a newcomer, close to 1 for a legend. */
export const grit = (xp: number) => 1 - Math.exp(-xp / 900);

export interface GameRecord {
  hands: number;
  /** 0 = last or broke, 1 = won. */
  result: number;
  won: boolean;
  /** How well the decisions were graded, 0–100. Unknown for bots. */
  accuracy?: number;
}
/** Playing teaches a little, playing well and winning teach more. */
export function grow(c: Character, r: GameRecord): Character {
  const quality = r.accuracy === undefined ? 0.6 : unit((r.accuracy - 40) / 50);
  const xp = c.xp + r.hands * (0.6 + 0.8 * quality) + (r.hands >= 5 ? 12 * r.result + (r.won ? 25 : 0) : 0);
  return { ...c, xp: Math.round(xp * 10) / 10, games: c.games + 1, wins: c.wins + (r.won ? 1 : 0) };
}

// --- Resting mood and starting mood -------------------------------------------------------
export function baseline(ch: Character): Meters {
  const { o, c, e, a, n } = ch.traits;
  const g = grit(ch.xp);
  const p = 0.21 * e + 0.59 * a - 0.19 * n;
  const arousal = 0.15 * o + 0.3 * a + 0.57 * n;
  const d = 0.25 * o + 0.17 * c + 0.6 * e - 0.32 * a;
  return {
    spirits: clamp(56 + 26 * p, 25, 88),
    composure: clamp(64 - 30 * arousal + 7 * c + 14 * g, 25, 95),
    confidence: clamp(53 + 28 * d + 10 * g, 25, 92),
    energy: clamp(72 + 9 * e - 4 * n, 45, 92),
    focus: clamp(60 + 20 * c - 7 * o + 8 * g, 30, 92),
    patience: clamp(60 + 17 * c - 11 * e - 11 * n + 8 * g, 25, 92),
  };
}

/** Everybody walks in with something on their mind. */
export function newMind(ch: Character, rng: Rng): Mind {
  const b = baseline(ch);
  const meters = Object.fromEntries(METERS.map((m) => [m, Math.round(clamp(b[m] + rng.gauss() * 13, 12, 96))])) as Meters;
  const mind: Mind = { meters, mood: 'calm', cold: 0, quirk: rng.next() };
  mind.mood = moodOf(mind, ch.traits);
  return mind;
}

export function moodOf(m: Mind, t: Traits): Mood {
  const P = c1(m.meters.spirits), C = c1(m.meters.composure), D = c1(m.meters.confidence), E = c1(m.meters.energy), F = c1(m.meters.focus), T = c1(m.meters.patience);
  const s: Record<Mood, number> = {
    calm: 0.2 + 0.4 * C + 0.12 * P + 0.1 * T,
    focused: 0.95 * F + 0.15 * C - 0.08,
    happy: 1.05 * P + 0.15 * D - 0.02,
    talkative: 0.6 * P + 0.42 * t.e + 0.2 * E - 0.1,
    sad: -0.95 * P - 0.35 * E - 0.25 * D + 0.12,
    angry: -0.6 * P - 0.75 * C + 0.35 * D + 0.05,
    nervous: -0.65 * C - 0.75 * D - 0.03,
    frustrated: -0.55 * T - 0.45 * C - 0.3 * P + 0.12,
    fidgety: -0.75 * T + 0.4 * E - 0.1 * C,
    tired: -1.3 * E + 0.08,
    strange: 0.6 * t.o + 0.55 * m.quirk - 0.35 * Math.abs(P) - 0.3,
  };
  // Moods last: changing takes a clear push.
  s[m.mood] += 0.07;
  return MOODS.reduce((a, b) => (s[b] > s[a] ? b : a));
}

// --- Events ---------------------------------------------------------------------------------
export type Feeling = Partial<Meters>;

/** Change the meters. Losses, needling and shocks land harder on touchy people and softer on veterans. */
export function feel(m: Mind, ch: Character, f: Feeling) {
  const soft = 1 - 0.5 * grit(ch.xp);
  const touchy = (1 + 0.55 * ch.traits.n) * soft;
  for (const k of METERS) {
    const x = f[k];
    if (x) m.meters[k] = clamp(m.meters[k] + (x < 0 && k !== 'energy' ? x * touchy : x));
  }
  m.mood = moodOf(m, ch.traits);
}

export interface Outcome {
  /** Chips won or lost on the hand as a share of the stack it started with, squeezed into -1–1. */
  swing: number;
  played: boolean;
  won: boolean;
  /** Was winning with one card to come, and lost at showdown. */
  badBeat: boolean;
  /** Put real money in, then folded and never saw what beat them. */
  pushedOut: boolean;
  potBb: number;
}

/** What this hand meant to one player, using only what the whole table saw. */
export function outcome(g: GameState, seat: number): Outcome {
  const s = g.seats[seat]!;
  const v = variantOf(g);
  const got = g.results.reduce((a, p) => a + p.winners.filter((w) => w.seat === seat).reduce((b, w) => b + w.amount, 0), 0);
  const net = got - s.total;
  const shown = g.seats.filter((x) => x.total > 0 && !x.folded);
  let badBeat = false;
  if (net < 0 && !s.folded && shown.length > 1 && v.family === 'community' && g.board.length === 5) {
    const at = (id: number) => hiValue(v, g.seats[id]!.hole, g.board.slice(0, 4));
    badBeat = shown.every((x) => x.id === seat || at(x.id) < at(seat));
  }
  return {
    swing: Math.tanh((2.2 * net) / Math.max(1, s.startStack)), played: g.log.some((e) => e.seat === seat && (e.type === 'call' || e.type === 'raise')), won: net > 0, badBeat,
    pushedOut: s.folded && s.total > 5 * g.stakes.bb, potBb: got / g.stakes.bb,
  };
}

/** After a hand: react to it, get a little more tired, then drift back towards your usual self. */
export function afterHand(m: Mind, ch: Character, o: Outcome, rng: Rng) {
  m.cold = o.played ? 0 : m.cold + 1;
  const x = Math.abs(o.swing);
  const f: Feeling = { energy: -0.55 - 0.25 * unit(-ch.traits.c) };
  const add = (k: Meter, v: number) => {
    f[k] = (f[k] ?? 0) + v;
  };
  if (o.won) {
    add('spirits', 3 + 26 * x), add('confidence', 2 + 22 * x), add('composure', 2 + 9 * x), add('patience', 6), add('energy', 5 * x);
  } else if (o.swing < 0) {
    // Losing hurts about twice as much as the same win pleases.
    add('spirits', -34 * x), add('confidence', -26 * x), add('composure', -36 * x), add('patience', -14 * x), add('focus', -10 * x);
  }
  if (o.badBeat) add('composure', -17), add('spirits', -10), add('patience', -8);
  if (o.pushedOut) add('patience', -6), add('confidence', -5);
  if (m.cold >= 3) add('patience', -2.6), add('focus', -1.4);
  feel(m, ch, f);

  const b = baseline(ch);
  const back = 0.1 * (1 - 0.35 * ch.traits.n) + 0.07 * grit(ch.xp);
  for (const k of METERS) m.meters[k] = clamp(m.meters[k] + (k === 'energy' ? 0 : (b[k] - m.meters[k]) * back) + rng.gauss() * 1.6);
  m.quirk = unit(m.quirk + rng.gauss() * 0.12);
  m.mood = moodOf(m, ch.traits);
}

/** Moods spread. A cool, sure opponent unsettles people; one who is falling apart encourages them. */
export function tableTalk(minds: { m: Mind; ch: Character }[], hero: { m: Mind; ch: Character }) {
  const mean = [...minds, hero].reduce((a, x) => a + x.m.meters.spirits, 0) / (minds.length + 1);
  const aura = ((c1(hero.m.meters.confidence) + c1(hero.m.meters.composure)) / 2) * (1 + 0.6 * grit(hero.ch.xp));
  for (const { m, ch } of minds) {
    const open = (1 + 0.6 * ch.traits.n) * (1 - 0.5 * grit(ch.xp));
    m.meters.spirits = clamp(m.meters.spirits + (mean - m.meters.spirits) * 0.05);
    m.meters.confidence = clamp(m.meters.confidence - 3.2 * aura * open);
    m.mood = moodOf(m, ch.traits);
  }
}

/** Things you can say to somebody. */
export type Remark = 'needle' | 'praise' | 'stare';
/** Returns whether it landed the way it was meant. */
export function remark(m: Mind, ch: Character, r: Remark, hero: Mind): boolean {
  if (r === 'praise') {
    feel(m, ch, { spirits: 7 + 4 * ch.traits.a, composure: 5, patience: 4, confidence: 3 });
    return true;
  }
  const nerve = (c1(hero.meters.confidence) + 1) / 2;
  const thick = 0.45 + 0.3 * grit(ch.xp) - 0.3 * ch.traits.n;
  const landed = nerve > thick * 0.75;
  if (r === 'needle') feel(m, ch, landed ? { composure: -8, spirits: -5, patience: -4 } : { confidence: 6, spirits: 3 });
  else feel(m, ch, landed ? { confidence: -9, focus: -4 } : { confidence: 5, composure: 3 });
  return landed;
}

// --- How it shows in their play ----------------------------------------------------------------
/** Small, capped nudges, so difficulty levels keep their order whatever the mood. */
export interface Tone {
  /** Added to the equity needed to continue. Negative plays more hands. */
  enter: number;
  /** Lowers the bar for betting and raising. */
  push: number;
  /** Extra misjudgement. */
  noise: number;
}
export const FLAT: Tone = { enter: 0, push: 0, noise: 0 };

export function toneOf(m: Mind): Tone {
  const { composure, confidence, energy, focus, patience } = m.meters;
  const tilt = unit((42 - composure) / 42);
  const doubt = unit(-c1(confidence)) * (1 - tilt * 0.6);
  return {
    enter: clamp(-0.06 * tilt - 0.03 * unit(-c1(patience)) + 0.045 * doubt, -0.08, 0.05),
    push: clamp(0.07 * tilt + 0.025 * unit(c1(confidence)) - 0.05 * doubt, -0.05, 0.08),
    noise: clamp(0.035 * tilt + 0.025 * unit(-c1(energy)) + 0.015 * unit(-c1(focus)), 0, 0.05),
  };
}

/** Plain words for the tone, or null when they are playing their normal game. */
export function readTone(t: Tone): string | null {
  if (t.enter < -0.025 && t.push > 0.025) return 'Playing too many hands and betting hard.';
  if (t.enter < -0.012) return 'Playing more hands than usual.';
  if (t.push < -0.012) return 'Playing scared. Folds and checks more.';
  if (t.push > 0.018) return 'Betting with extra swagger.';
  if (t.noise > 0.012) return 'Making more mistakes than usual.';
  return null;
}

/** The same, at a table where nobody folds or bluffs. */
export function readHouseTone(t: Tone): string | null {
  if (t.push > 0.05) return 'Chasing. Bets well above their usual.';
  if (t.push > 0.018) return 'Betting bigger than usual.';
  if (t.push < -0.012) return 'Playing it safe with small bets.';
  if (t.noise > 0.012) return 'Slipping. More wrong plays than usual.';
  return null;
}

// --- Personalities to choose from ----------------------------------------------------------------
export interface Persona {
  id: string;
  name: string;
  blurb: string;
  traits: Traits;
}
export const PERSONAS: Persona[] = [
  { id: 'steady', name: 'Steady hand', blurb: 'Slow to rattle, quick to recover.', traits: { o: 0, c: 0.5, e: 0, a: 0.1, n: -0.6 } },
  { id: 'hothead', name: 'Hothead', blurb: 'Big swings. Dangerous when angry.', traits: { o: 0, c: -0.4, e: 0.6, a: -0.6, n: 0.8 } },
  { id: 'joker', name: 'Joker', blurb: 'Cheerful, chatty, easily bored.', traits: { o: 0.7, c: -0.4, e: 0.8, a: 0.5, n: 0 } },
  { id: 'shark', name: 'Shark', blurb: 'Confident, focused and a little cold.', traits: { o: 0.1, c: 0.7, e: 0.4, a: -0.7, n: -0.4 } },
  { id: 'worrier', name: 'Worrier', blurb: 'Careful and tense. Losses sting.', traits: { o: 0.1, c: 0.4, e: -0.5, a: 0.4, n: 0.7 } },
  { id: 'drifter', name: 'Drifter', blurb: 'Quiet, curious, a bit odd.', traits: { o: 0.9, c: -0.2, e: -0.5, a: 0.1, n: -0.1 } },
];
export const personaById = (id: string) => PERSONAS.find((p) => p.id === id) ?? PERSONAS[0]!;
