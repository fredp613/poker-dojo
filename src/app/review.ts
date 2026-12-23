import type { DecisionRecord, Hand } from '../db/schema';

export const GRADE_ORDER = ['best', 'good', 'inaccuracy', 'mistake', 'blunder'];

export interface Moment {
  hand: number;
  hole: string;
  d: DecisionRecord;
}

export interface Takeaway {
  title: string;
  advice: string;
  times: number;
  cost: number;
}

const kind = (label: string) => (/^(Bet|Raise|All in|Complete)/.test(label) ? 'raise' : /^(Throw|Stand)/.test(label) ? 'draw' : label.split(' ')[0]!.toLowerCase());

/** What went wrong, grouped by the kind of mistake, so the advice is about habits and not single hands. */
const PATTERNS: Record<string, [title: string, advice: string]> = {
  'call>fold': ['You called when folding was better', 'Compare the price with your share of the pot before you call. If you need more than you have, let it go.'],
  'raise>fold': ['You put chips in when folding was better', 'A bluff needs a hand that can improve or a player who will fold. Without either, save the chips.'],
  'fold>call': ['You folded hands worth a call', 'When the price is low, you do not need to be ahead. Check the price to call first.'],
  'fold>raise': ['You folded hands worth playing', 'Strong starts and strong draws want more chips in, not fewer.'],
  'check>raise': ['You checked when betting was better', 'If worse hands will call, bet. If better hands will fold, bet.'],
  'call>raise': ['You called when raising was better', 'Raising wins the pot two ways: they fold now, or they pay more when you are ahead.'],
  'raise>check': ['You bet when checking was better', 'If only better hands call and worse hands fold, a bet gains nothing. Check and see the next card.'],
  'raise>call': ['You raised when calling was better', 'With a middling hand, keep the pot small and let them keep bluffing.'],
  'raise>raise': ['Right idea, wrong bet size', 'Bigger with strong hands and draws when the board is dangerous, smaller when it is quiet.'],
  'draw>draw': ['You swapped the wrong cards', 'Decide what you are drawing to first, then keep only the cards that help it.'],
};

export interface GameReview {
  hands: Hand[];
  decisions: number;
  accuracy: number;
  lossBb: number;
  grades: Record<string, number>;
  streets: { street: string; n: number; accuracy: number; lossBb: number }[];
  moments: Moment[];
  takeaways: Takeaway[];
}

export function reviewGame(all: Hand[], sessionId: string): GameReview {
  const hands = all.filter((h) => h.sessionId === sessionId).sort((a, b) => a.detail.no - b.detail.no);
  const list: Moment[] = hands.flatMap((h) => h.detail.decisions.map((d) => ({ hand: h.detail.no, hole: h.detail.hole, d })));
  const grades: Record<string, number> = Object.fromEntries(GRADE_ORDER.map((g) => [g, 0]));
  const streets = new Map<string, { n: number; acc: number; loss: number }>();
  const habits = new Map<string, { times: number; cost: number }>();
  for (const { d } of list) {
    grades[d.grade] = (grades[d.grade] ?? 0) + 1;
    const s = streets.get(d.street) ?? { n: 0, acc: 0, loss: 0 };
    streets.set(d.street, { n: s.n + 1, acc: s.acc + d.accuracy, loss: s.loss + d.lossBb });
    if (d.grade === 'best' || d.grade === 'good') continue;
    const key = `${kind(d.did)}>${kind(d.best)}`;
    const p = habits.get(key) ?? { times: 0, cost: 0 };
    habits.set(key, { times: p.times + 1, cost: p.cost + d.lossBb });
  }
  return {
    hands, decisions: list.length, grades,
    accuracy: list.length ? list.reduce((a, x) => a + x.d.accuracy, 0) / list.length : 0,
    lossBb: list.reduce((a, x) => a + x.d.lossBb, 0),
    streets: [...streets].map(([street, s]) => ({ street, n: s.n, accuracy: s.acc / s.n, lossBb: s.loss })),
    moments: list.filter((x) => ['inaccuracy', 'mistake', 'blunder'].includes(x.d.grade)).sort((a, b) => b.d.lossBb - a.d.lossBb).slice(0, 5),
    takeaways: [...habits].filter(([k]) => PATTERNS[k]).sort((a, b) => b[1].cost - a[1].cost).slice(0, 3)
      .map(([k, v]) => ({ title: PATTERNS[k]![0], advice: PATTERNS[k]![1], times: v.times, cost: v.cost })),
  };
}

/** The worst grade in a hand, which colours it in the list. */
export const worstGrade = (h: Hand): string => h.detail.decisions.reduce((w, d) => (GRADE_ORDER.indexOf(d.grade) > GRADE_ORDER.indexOf(w) ? d.grade : w), h.detail.decisions.length ? 'best' : '');
