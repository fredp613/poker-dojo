import type { Analysis, Judgement, Line } from './ai/analysis';
import { VARIANTS, type VariantId } from './variants';

export interface Coach {
  id: string;
  name: string;
  rank: number;
  unlock: number;
  focus: string;
  bio: string;
  /** What this coach reveals when asked for a hint. */
  sees: { odds: boolean; best: boolean; ev: boolean; mix: boolean };
  effort: number;
  voice: { good: string[]; bad: string[]; open: string[] };
}

export const COACHES: Coach[] = [
  {
    id: 'mabel', name: 'Mabel Okafor', rank: 1, unlock: 0, focus: 'Which hands to play',
    bio: 'Ran the Thursday game at a curling club for thirty years. Folds more than you do.',
    sees: { odds: false, best: true, ev: false, mix: false }, effort: 0.6,
    voice: { open: ['Take your time.', 'One thing at a time.'], good: ['That will do nicely.', 'Good. Same again next time.'], bad: ['Let that one go sooner.', 'We will get there.'] },
  },
  {
    id: 'teo', name: 'Teo Marchetti', rank: 2, unlock: 1050, focus: 'Pot odds',
    bio: 'Former bookkeeper. Thinks every decision is a price, and he is usually right.',
    sees: { odds: true, best: true, ev: false, mix: false }, effort: 0.7,
    voice: { open: ['What is the price?', 'Count the pot first.'], good: ['You paid the right price.', 'The numbers agree with you.'], bad: ['You overpaid there.', 'Check the price before you call.'] },
  },
  {
    id: 'june', name: 'June Whitefeather', rank: 3, unlock: 1150, focus: 'Betting for value',
    bio: 'Grinds limit games and hates missing a bet more than losing a pot.',
    sees: { odds: true, best: true, ev: false, mix: false }, effort: 0.8,
    voice: { open: ['Who pays you off?', 'Are you ahead? Then charge them.'], good: ['You got paid. Good.', 'Nice, no free cards.'], bad: ['You left chips out there.', 'Bet when you are ahead.'] },
  },
  {
    id: 'anders', name: 'Anders Holm', rank: 4, unlock: 1250, focus: 'Reading opponents',
    bio: 'Quiet. Remembers what you did on the flop and will bring it up on the river.',
    sees: { odds: true, best: true, ev: true, mix: false }, effort: 0.9,
    voice: { open: ['Replay their hand from the start.', 'What do they hold here?'], good: ['You read that well.', 'Their story did not add up. You noticed.'], bad: ['Listen to the earlier bets.', 'Their line meant strength.'] },
  },
  {
    id: 'priyanka', name: 'Priyanka Rao', rank: 5, unlock: 1350, focus: 'Bet sizing',
    bio: 'Taught game theory, then got tired of only writing it on whiteboards.',
    sees: { odds: true, best: true, ev: true, mix: false }, effort: 1,
    voice: { open: ['Pick the size, then the hand.', 'What does each size say?'], good: ['Good size.', 'That puts them in a bind.'], bad: ['Right idea, wrong size.', 'That size only gets called by better.'] },
  },
  {
    id: 'cass', name: 'Cass Beaumont', rank: 6, unlock: 1500, focus: 'Tournament pressure',
    bio: 'Has bubbled more tournaments than most people enter. Knows what a chip is worth.',
    sees: { odds: true, best: true, ev: true, mix: false }, effort: 1.1,
    voice: { open: ['Who is scared of busting?', 'Check the stacks.'], good: ['Pressure in the right place.', 'Survive and advance.'], bad: ['Those chips cost more than they win.', 'Too thin for this stage.'] },
  },
  {
    id: 'ibrahim', name: 'Ibrahim Sesay', rank: 7, unlock: 1650, focus: 'Balance and bluffing',
    bio: 'Bluffs exactly as often as he should. Will not tell you when.',
    sees: { odds: true, best: true, ev: true, mix: true }, effort: 1.3,
    voice: { open: ['What would your whole range do?', 'Be hard to read.'], good: ['Balanced. Nothing to exploit.', 'They cannot do much about that.'], bad: ['You are too easy to read here.', 'A sharp player punishes that.'] },
  },
  {
    id: 'vesna', name: 'Vesna Kovač', rank: 8, unlock: 1850, focus: 'The full solver view',
    bio: 'Won everything once, retired, and came back because she disagreed with a hand.',
    sees: { odds: true, best: true, ev: true, mix: true }, effort: 1.6,
    voice: { open: ['Prove it.', 'Show me the second-best line first.'], good: ['Correct.', 'I would have done the same.'], bad: ['No. Look again.', 'You know better than that.'] },
  },
];

export const coachById = (id: string) => COACHES.find((c) => c.id === id) ?? COACHES[0]!;
export const isUnlocked = (c: Coach, peak: number) => peak >= c.unlock;

const pct = (x: number) => `${Math.round(x * 100)}%`;
const pick = (a: string[], n: number) => a[Math.abs(n) % a.length]!;

export interface Hint {
  opener: string;
  advice: string;
  why: string;
  lines: Line[];
  showEv: boolean;
  showMix: boolean;
}

/** Turn numbers into a sentence. Every claim here comes from the analysis, never from flavour text. */
export function hint(c: Coach, a: Analysis, variant: VariantId, turn: number): Hint {
  const best = a.lines[a.best]!;
  const parts: string[] = [];
  if (a.kind === 'draw') {
    parts.push(best.action.discard!.length ? `That draw wins about ${pct(a.equity)} of the time here.` : `You are already good enough: about ${pct(a.equity)} to win.`);
  } else {
    if (a.need > 0) {
      parts.push(c.sees.odds
        ? `Calling costs ${pct(a.need)} of the final pot and you hold about ${pct(a.equity)} of it.`
        : a.equity > a.need ? 'You have enough of the pot to carry on.' : 'You do not win often enough to pay for this.');
      if (best.action.type === 'fold' && a.equity > a.need) parts.push('The raw odds look close, but this hand is hard to play well later.');
    } else if (c.sees.odds) parts.push(`You hold about ${pct(a.equity)} of this pot.`);
    if (best.action.type === 'raise') parts.push(a.equity > 0.55 ? 'You are ahead often enough to want more chips in.' : 'Betting can win it now, and you still have chances when called.');
    if (best.action.type === 'check') parts.push('Betting mostly folds out hands you beat.');
    if (a.bubble > 1.15 && c.rank >= 6) parts.push(`With the prizes this close, losing chips hurts ${a.bubble.toFixed(1)} times as much as winning them helps.`);
  }
  if (a.made && c.rank <= 3) parts.push(`You have: ${a.made.toLowerCase()}.`);
  if (VARIANTS[variant].hiLo) parts.push('Look for hands that can win both halves.');
  return { opener: pick(c.voice.open, turn), advice: best.label, why: parts.join(' '), lines: a.lines.slice(0, a.kind === 'draw' ? 4 : 6), showEv: c.sees.ev, showMix: c.sees.mix };
}

export function reaction(c: Coach, j: Judgement, a: Analysis, turn: number): string {
  const ok = j.grade === 'best' || j.grade === 'good';
  const line = pick(ok ? c.voice.good : c.voice.bad, turn);
  return ok || !c.sees.best ? line : `${line} ${a.lines[a.best]!.label} was better.`;
}
