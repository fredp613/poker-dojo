import { type Card, rankOf, suitOf } from '../cards';
import type { Variant } from '../variants';

/**
 * Rule-based draw policy. Returns how many cards to throw and every index ordered worst
 * first, so a caller can also ask "if they drew three, which three?".
 */
export function drawPolicy(v: Variant, hand: Card[], drawsLeft: number): { n: number; order: number[] } {
  return v.rank === '27' ? policy27(hand, drawsLeft) : policyHigh(hand);
}

function policy27(hand: Card[], drawsLeft: number): { n: number; order: number[] } {
  const idx = [0, 1, 2, 3, 4];
  const seen = new Set<number>();
  const badness = new Map<number, number>();
  for (const i of [...idx].sort((a, b) => rankOf(hand[a]!) - rankOf(hand[b]!))) {
    const r = rankOf(hand[i]!);
    badness.set(i, seen.has(r) ? 100 + r : r);
    seen.add(r);
  }
  const order = [...idx].sort((a, b) => badness.get(b)! - badness.get(a)!);
  // Keep an eight or better with draws to come, a nine or ten on the last one.
  const limit = drawsLeft >= 3 ? 6 : drawsLeft === 2 ? 6 : 7;
  let n = order.filter((i) => badness.get(i)! > limit).length;
  if (n === 0) {
    const rs = hand.map(rankOf).sort((a, b) => a - b);
    const straight = rs.every((r, i) => i === 0 || r === rs[i - 1]! + 1);
    const flush = hand.every((c) => suitOf(c) === suitOf(hand[0]!));
    if (straight || flush) n = 1;
  }
  return { n, order };
}

function policyHigh(hand: Card[]): { n: number; order: number[] } {
  const idx = [0, 1, 2, 3, 4];
  const cnt = new Map<number, number>();
  const suits = new Map<number, number>();
  for (const c of hand) {
    cnt.set(rankOf(c), (cnt.get(rankOf(c)) ?? 0) + 1);
    suits.set(suitOf(c), (suits.get(suitOf(c)) ?? 0) + 1);
  }
  const by = (keep: (i: number) => number) => [...idx].sort((a, b) => keep(a) - keep(b) || rankOf(hand[a]!) - rankOf(hand[b]!));
  const groups = [...cnt.values()].sort((a, b) => b - a);
  const rs = [...cnt.keys()].sort((a, b) => a - b);
  const pat =
    (groups[0] === 3 && groups[1] === 2) || groups[0] === 4 || suits.size === 1 ||
    (rs.length === 5 && (rs[4]! - rs[0]! === 4 || (rs[4] === 12 && rs[3] === 3)));
  const order = by((i) => cnt.get(rankOf(hand[i]!))!);
  if (pat) return { n: 0, order };
  if (groups[0]! >= 2) return { n: order.filter((i) => cnt.get(rankOf(hand[i]!)) === 1).length, order };
  const fs = [...suits].find(([, k]) => k === 4);
  if (fs) return { n: 1, order: by((i) => (suitOf(hand[i]!) === fs[0] ? 1 : 0)) };
  for (const [lo, hi] of [[1, 4], [0, 3]] as const) {
    if (rs[hi]! - rs[lo]! === 3 && rs[lo]! > 0 && rs[hi]! < 12) {
      const keep = new Set(rs.slice(lo, hi + 1));
      return { n: 1, order: by((i) => (keep.has(rankOf(hand[i]!)) ? 1 : 0)) };
    }
  }
  // Nothing made: keep the top two if both are jack or better, otherwise just the ace or best card.
  const high = hand.filter((c) => rankOf(c) >= 9).length;
  return { n: high >= 2 ? 3 : 4, order };
}
