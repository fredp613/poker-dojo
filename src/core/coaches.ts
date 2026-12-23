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

export interface Reason {
  title: string;
  text: string;
}

export interface Alternative {
  line: Line;
  title: string;
  text: string;
  /** Average cost compared with the best play, in chips. */
  cost: number;
}

export interface Hint {
  opener: string;
  advice: string;
  /** One sentence for when there is no time to read the rest. */
  short: string;
  reasons: Reason[];
  alternative: Alternative | null;
  lines: Line[];
  showEv: boolean;
  showMix: boolean;
}

const chipsIn = (a: Analysis, l: Line) => (l.action.type === 'raise' ? l.action.to! : l.action.type === 'call' ? a.facts.toCall : 0);
/** "Raise to 60 (50% pot)" as a button would say it: "Raise to $60". Card names in draw games are left alone. */
export const dress = (label: string, fmt: (n: number) => string, keepNote = true) =>
  (keepNote ? label : label.replace(/ \(.*\)/, '')).replace(/^(Bet|Raise to|Call|All in \() ?(\d+)/, (_, w: string, n: string) => `${w}${w.endsWith('(') ? '' : ' '}${fmt(Number(n))}`);
const list = (x: string[]) => (x.length < 2 ? (x[0] ?? '') : `${x.slice(0, -1).join(', ')} and ${x.at(-1)}`);

/**
 * A play that risks more than the best one yet stays defensible: it gives up little on average,
 * or a balanced player would sometimes choose it. Null when nothing qualifies.
 */
export function riskier(a: Analysis, bb: number, fmt: (n: number) => string): Alternative | null {
  const best = a.lines[a.best]!;
  const cost = (l: Line) => Math.max(0, best.ev - l.ev);
  if (a.kind === 'draw') {
    // More cards swapped means more left to luck.
    const l = a.lines.find((x) => x !== best && x.action.discard!.length > best.action.discard!.length && cost(x) < 0.07 * a.pot);
    return l ? { line: l, cost: cost(l), title: dress(l.label, fmt, false), text: `This leaves more to luck. It wins about ${pct(cost(l) / Math.max(1, a.pot))} less often than the best swap, but it can turn into a bigger hand.` } : null;
  }
  const pool = a.lines.filter((l) => l !== best && chipsIn(a, l) > chipsIn(a, best) && (cost(l) <= Math.max(0.12 * a.pot, 0.35 * bb) || (l.freq > 0.12 && cost(l) < 0.2 * a.pot)));
  const l = pool.sort((x, y) => cost(x) - cost(y))[0];
  if (!l) return null;
  const parts: string[] = [];
  if (l.action.type === 'raise') {
    if (l.folds !== undefined && l.folds > 0.12) parts.push(`They fold about ${pct(l.folds)} of the time, and you win the pot at once.`);
    else parts.push('It builds a bigger pot for the times you win.');
    if (l.called !== undefined) parts.push(l.called < 0.45 ? `The risk: when they do not fold, you hold only about ${pct(l.called)} of a pot that has grown.` : `When they do not fold, you still hold about ${pct(l.called)}, but more of your stack is at stake.`);
  } else if (best.action.type === 'fold') {
    parts.push(`You are ${a.need > a.equity ? 'a little short of the price' : 'close to the price'}: you need ${pct(a.need)} and hold about ${pct(a.equity)}.`);
    parts.push(a.facts.outs ? `It pays off when one of your ${a.facts.outs} outs lands, or when they are bluffing.` : 'It pays off when they are bluffing more than usual.');
  }
  parts.push(cost(l) < 0.05 * bb ? 'On average it is nearly as good as the best play, with bigger swings.' : `On average it gives up about ${fmt(Math.max(1, Math.round(cost(l))))} compared with the best play.`);
  return { line: l, cost: cost(l), title: dress(l.label, fmt, false), text: parts.join(' ') };
}

/** Turn the numbers into an argument. Every claim comes from the analysis, never from flavour text. */
export function hint(c: Coach, a: Analysis, variant: VariantId, turn: number, bb: number, fmt: (n: number) => string = String): Hint {
  const best = a.lines[a.best]!;
  const plain = (l: Line) => dress(l.label, fmt, false);
  const f = a.facts;
  const V = VARIANTS[variant];
  const t = best.action.type;
  const reasons: Reason[] = [];
  const say = (title: string, ...parts: (string | false | null | undefined)[]) => {
    const text = parts.filter(Boolean).join(' ');
    if (text) reasons.push({ title, text });
  };
  const gap = a.equity - a.need;
  let short: string;

  if (a.kind === 'draw') {
    const n = best.action.discard!.length;
    short = n ? `Swapping ${n === 1 ? 'one card' : `${n} cards`} wins about ${pct(a.equity)} of the time.` : `You are already good enough: about ${pct(a.equity)} to win.`;
    say('Your hand', a.made && `You hold ${a.made[0]!.toLowerCase()}${a.made.slice(1)}.`, n ? 'The cards you keep give you the most ways to finish ahead.' : 'Swapping anything makes the hand worse more often than better.');
    const second = a.lines.find((l) => l !== best);
    say('Next best', second && `${second.label} wins about ${pct(second.ev / Math.max(1, a.pot))}, against ${pct(a.equity)} for this.`);
  } else {
    const fair = 1 / (f.players + 1);
    short = f.toCall > 0
      ? gap >= 0 ? `You need ${pct(a.need)} and hold about ${pct(a.equity)}.` : `You need ${pct(a.need)} but hold only about ${pct(a.equity)}.`
      : `You hold about ${pct(a.equity)} of this pot.`;

    say('Your hand',
      a.made ? `You have ${/^[A-Z][a-z]/.test(a.made) ? a.made[0]!.toLowerCase() + a.made.slice(1) : a.made}.` : null,
      `Against ${f.players === 1 ? 'one opponent' : `${f.players} opponents`} an even share would be ${pct(fair)}. You have about ${pct(a.equity)}, so you are ${a.equity > fair * 1.25 ? 'well ahead of average' : a.equity > fair * 0.9 ? 'about average' : 'behind'}.`,
      f.outs > 0 && f.streetsLeft > 0 && `${f.outs} ${f.outs === 1 ? 'card puts' : 'cards put'} you in front, and one comes next about ${pct(f.hit)} of the time.`,
      V.hiLo && 'Remember that the low half counts too: hands that can win both halves are worth the most.');

    if (f.toCall > 0) {
      const spare = Math.round(Math.abs(gap) * 100);
      say('The price',
        `It costs ${fmt(f.toCall)} to win a pot of ${fmt(f.pot)}, so a call breaks even if you win ${pct(a.need)} of the time.`,
        gap >= 0 ? `You have ${spare} ${spare === 1 ? 'point' : 'points'} to spare.` : `You are ${spare} ${spare === 1 ? 'point' : 'points'} short.`,
        t === 'fold' && gap > 0 && 'That looks like enough, but weak hands like this lose more on later bets than the odds show.');
    }

    const reads = f.foes.slice().sort((x, y) => x.top - y.top).slice(0, 2);
    say('What they may have', ...reads.map((r) => {
      const strength = r.top < 0.12 ? 'a very strong range' : r.top < 0.3 ? 'a strong range' : r.top < 0.6 ? 'a middling range' : 'almost anything';
      return `${r.name} ${r.did}. That fits ${strength}, about the top ${pct(r.top)} of hands${r.likely.length ? `, most often ${list(r.likely.map((l) => `${l.name} (${pct(l.p)})`))}` : ''}.${r.ahead !== undefined ? ` They are ahead of you now about ${pct(r.ahead)} of the time.` : ''}`;
    }));

    say('The situation',
      f.behind > 0 && t !== 'fold' && `${f.behind === 1 ? 'One player still acts' : `${f.behind} players still act`} after you, so leave room for a raise.`,
      f.behind === 0 && f.lastToAct && f.streetsLeft > 0 && 'You act last on later streets, which makes every hand easier to play.',
      !f.lastToAct && f.streetsLeft > 0 && V.family !== 'stud' && 'You act before others on later streets, so marginal hands are harder to play well.',
      f.spr < 1.5 && f.spr > 0 ? 'Little is left behind compared with the pot, so you are close to committed.' : f.spr > 8 && f.streetsLeft > 0 && 'Stacks are deep, so one pair rarely wants a huge pot.',
      a.bubble > 1.15 && `With the prizes this close, losing chips hurts ${a.bubble.toFixed(1)} times as much as winning them helps.`);

    if (t === 'raise') {
      say('What the bet does',
        best.folds !== undefined && `They fold about ${pct(best.folds)} of the time, and you take ${fmt(f.pot)} at once.`,
        best.called !== undefined && (best.called > 0.55 ? `When they continue you are still the favourite, with about ${pct(best.called)}. This is a bet for value.` : best.called > 0.4 ? `When they continue you have about ${pct(best.called)}, so you win both ways: folds now, and a fair share later.` : `When they continue you have only about ${pct(best.called)}. This works because of the folds, so be ready to give up.`));
    }

    const others = a.lines.filter((l) => l !== best).sort((x, y) => y.ev - x.ev);
    const why = (l: Line): string | null => {
      const less = fmt(Math.max(1, Math.round(best.ev - l.ev)));
      if (best.ev - l.ev < 0.05 * bb) return `${plain(l)} is almost as good.`;
      switch (l.action.type) {
        case 'fold': return `Folding gives up a hand worth about ${fmt(Math.max(1, Math.round(best.ev)))} on average.`;
        case 'check': return `Checking makes about ${less} less: ${a.equity > 0.55 ? 'worse hands see the next card for free' : 'it never wins the pot right now'}.`;
        case 'call': return `Calling makes about ${less} less: ${t === 'fold' ? 'you do not win often enough to pay the price' : 'it lets them draw cheaply and never makes them fold'}.`;
        default: return `${plain(l)} makes about ${less} less: ${l.called !== undefined && l.called < 0.45 ? `mostly better hands stay in, and you hold only ${pct(l.called)} against them` : t === 'raise' ? (l.action.to! > best.action.to! ? 'the bigger size scares off hands you beat' : 'the smaller size charges them too little') : 'it risks more chips than your edge justifies'}.`;
      }
    };
    const picks = others.filter((l, i) => i === others.findIndex((x) => x.action.type === l.action.type)).slice(0, 3);
    say('Why not something else', ...picks.map(why));
  }

  return {
    opener: pick(c.voice.open, turn), advice: plain(best), short, reasons, alternative: riskier(a, bb, fmt),
    lines: a.lines.slice(0, a.kind === 'draw' ? 4 : 6), showEv: c.sees.ev, showMix: c.sees.mix,
  };
}

export function reaction(c: Coach, j: Judgement, a: Analysis, turn: number, fmt: (n: number) => string = String): string {
  const ok = j.grade === 'best' || j.grade === 'good';
  const line = pick(ok ? c.voice.good : c.voice.bad, turn);
  return ok || !c.sees.best ? line : `${line} ${dress(a.lines[a.best]!.label, fmt, false)} was better.`;
}
