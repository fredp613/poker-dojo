import type { Hand, Session } from '../db/schema';

export interface Summary {
  hands: number;
  vpip: number;
  pfr: number;
  /** Bets and raises per call. */
  aggression: number;
  showdown: number;
  wonAtShowdown: number;
  winRate: number;
  accuracy: number;
  evLoss: number;
  grades: Record<string, number>;
}

const share = (n: number, d: number) => (d ? n / d : 0);

export function summarise(hands: Hand[]): Summary {
  const n = hands.length;
  const count = (f: (h: Hand) => boolean) => hands.filter(f).length;
  const sum = (f: (h: Hand) => number) => hands.reduce((a, h) => a + f(h), 0);
  const graded = hands.filter((h) => h.accuracy !== null);
  const sd = hands.filter((h) => h.showdown);
  const grades: Record<string, number> = { best: 0, good: 0, inaccuracy: 0, mistake: 0, blunder: 0 };
  for (const h of hands) for (const d of h.detail.decisions) grades[d.grade] = (grades[d.grade] ?? 0) + 1;
  return {
    hands: n, vpip: share(count((h) => h.vpip), n), pfr: share(count((h) => h.pfr), n),
    aggression: share(sum((h) => h.bets), sum((h) => h.calls)),
    showdown: share(sd.length, n), wonAtShowdown: share(sd.filter((h) => h.won).length, sd.length),
    winRate: share(sum((h) => h.netBb), n) * 100, accuracy: share(graded.reduce((a, h) => a + h.accuracy!, 0), graded.length),
    evLoss: share(sum((h) => h.evLossBb), n) * 100, grades,
  };
}

export interface Leak {
  title: string;
  advice: string;
}

/** Plain-language patterns, only when there is enough play to say something. */
export function leaks(hands: Hand[]): Leak[] {
  if (hands.length < 30) return [];
  const s = summarise(hands);
  const out: Leak[] = [];
  const community = hands.filter((h) => ['nlhe', 'short', 'lhe', 'plo', 'plo5', 'plo8'].includes(h.variant)).length > hands.length / 2;
  if (community && s.vpip > 0.42) out.push({ title: 'You play a lot of hands', advice: `You put money in with ${Math.round(s.vpip * 100)}% of them. Fold more weak starts, most of all when others act after you.` });
  if (community && s.vpip < 0.14) out.push({ title: 'You fold a lot of hands', advice: `You play only ${Math.round(s.vpip * 100)}%. Open more when few players are left to act.` });
  if (s.aggression < 0.8 && s.vpip > 0) out.push({ title: 'You call more than you bet', advice: 'Betting wins pots two ways: they fold, or you were ahead. Turn some calls into raises.' });
  if (s.showdown > 0.12 && s.wonAtShowdown < 0.42) out.push({ title: 'You pay to see losing hands', advice: `You win ${Math.round(s.wonAtShowdown * 100)}% of showdowns. Let more medium hands go on the last bet.` });
  const byStreet = new Map<string, number>();
  for (const h of hands) for (const d of h.detail.decisions) byStreet.set(d.street, (byStreet.get(d.street) ?? 0) + d.lossBb);
  const worst = [...byStreet].sort((a, b) => b[1] - a[1])[0];
  if (worst && worst[1] > 0.4 * [...byStreet.values()].reduce((a, b) => a + b, 0) && byStreet.size > 1)
    out.push({ title: `Most of your losses come on one street: ${worst[0].toLowerCase()}`, advice: `Decisions there cost you an estimated ${worst[1].toFixed(0)} big blinds in total.` });
  return out;
}

export interface RatingPoint {
  at: number;
  rating: number;
}
export const ratingLine = (sessions: Session[], mode: 'tournament' | 'cash'): RatingPoint[] =>
  sessions.filter((s) => s.mode === mode).sort((a, b) => a.endedAt - b.endedAt).map((s) => ({ at: s.endedAt, rating: s.ratingAfter }));
