import { type Card, rankWord } from './cards';

/**
 * Bitmask + histogram evaluator. Scores are integers where higher is always better, so
 * every game type (high, short-deck, ace-to-five low, deuce-to-seven low) compares the same way.
 *
 * High score layout: category << 20 | five rank nibbles.
 * Verified in tests against the exact combinatorial frequency of every category across
 * all 2,598,960 five-card hands, and against the independent `pokersolver` library.
 */
export const CAT = { high: 0, pair: 1, twoPair: 2, trips: 3, straight: 4, flush: 5, full: 6, quads: 7, straightFlush: 8 } as const;

/** Short-deck ranks a flush above a full house, so those two categories trade places. */
const SHORT_FLUSH = CAT.full;
const SHORT_FULL = CAT.flush;

const STRAIGHT = new Int8Array(8192).fill(-1);
const STRAIGHT_SHORT = new Int8Array(8192).fill(-1);
for (let m = 0; m < 8192; m++) {
  for (let hi = 12; hi >= 4; hi--) {
    if (((m >> (hi - 4)) & 31) === 31) {
      STRAIGHT[m] = hi;
      STRAIGHT_SHORT[m] = hi;
      break;
    }
  }
  if (STRAIGHT[m]! < 0 && (m & 0x100f) === 0x100f) STRAIGHT[m] = 3; // A-2-3-4-5
  if (STRAIGHT_SHORT[m]! < 0 && (m & 0x10f0) === 0x10f0) STRAIGHT_SHORT[m] = 7; // A-6-7-8-9
}

const counts = new Uint8Array(13);
const suitMask = new Int32Array(4);
const suitCount = new Uint8Array(4);

function topRanks(mask: number, n: number): number {
  let out = 0;
  for (let i = 0; i < n; i++) {
    const r = 31 - Math.clz32(mask);
    if (mask === 0) {
      out <<= 4;
      continue;
    }
    out = (out << 4) | r;
    mask &= ~(1 << r);
  }
  return out;
}

/** Best five-card high hand from 1–7+ cards. */
export function evalHigh(cards: ArrayLike<Card>, n = cards.length, short = false): number {
  counts.fill(0);
  suitMask.fill(0);
  suitCount.fill(0);
  let ranks = 0;
  for (let i = 0; i < n; i++) {
    const c = cards[i]!;
    const r = c >> 2;
    const s = c & 3;
    counts[r]!++;
    suitMask[s]! |= 1 << r;
    suitCount[s]!++;
    ranks |= 1 << r;
  }
  const table = short ? STRAIGHT_SHORT : STRAIGHT;
  let flushSuit = -1;
  for (let s = 0; s < 4; s++) if (suitCount[s]! >= 5) flushSuit = s;
  if (flushSuit >= 0) {
    const sf = table[suitMask[flushSuit]!]!;
    if (sf >= 0) return (CAT.straightFlush << 20) | (sf << 16);
  }
  let quad = -1;
  let trip = -1;
  let trip2 = -1;
  let pair = -1;
  let pair2 = -1;
  for (let r = 12; r >= 0; r--) {
    const k = counts[r]!;
    if (k === 4) {
      if (quad < 0) quad = r;
    } else if (k === 3) {
      if (trip < 0) trip = r;
      else if (trip2 < 0) trip2 = r;
    } else if (k === 2) {
      if (pair < 0) pair = r;
      else if (pair2 < 0) pair2 = r;
    }
  }
  if (quad >= 0) return (CAT.quads << 20) | (quad << 16) | (topRanks(ranks & ~(1 << quad), 1) << 12);
  const flush = flushSuit >= 0 ? topRanks(suitMask[flushSuit]!, 5) : -1;
  if (short && flush >= 0) return (SHORT_FLUSH << 20) | flush;
  if (trip >= 0 && (trip2 >= 0 || pair >= 0))
    return ((short ? SHORT_FULL : CAT.full) << 20) | (trip << 16) | (Math.max(trip2, pair) << 12);
  if (flush >= 0) return (CAT.flush << 20) | flush;
  const st = table[ranks]!;
  if (st >= 0) return (CAT.straight << 20) | (st << 16);
  if (trip >= 0) return (CAT.trips << 20) | (trip << 16) | (topRanks(ranks & ~(1 << trip), 2) << 8);
  if (pair2 >= 0)
    return (CAT.twoPair << 20) | (pair << 16) | (pair2 << 12) | (topRanks(ranks & ~(1 << pair) & ~(1 << pair2), 1) << 8);
  if (pair >= 0) return (CAT.pair << 20) | (pair << 16) | (topRanks(ranks & ~(1 << pair), 3) << 4);
  return topRanks(ranks, 5);
}

const LOW_BASE = 1 << 24;

/** Ace-to-five rank: ace = 0, deuce = 1 … king = 12. */
const lowRank = (c: Card) => ((c >> 2) + 1) % 13;

/** Eight-or-better low. Returns -1 when no low qualifies. */
export function evalLow8(cards: ArrayLike<Card>, n = cards.length): number {
  let mask = 0;
  for (let i = 0; i < n; i++) {
    const r = lowRank(cards[i]!);
    if (r < 8) mask |= 1 << r;
  }
  let out = 0;
  let k = 0;
  for (let r = 0; r < 8 && k < 5; r++) if (mask & (1 << r)) {
    out |= 1 << r;
    k++;
  }
  return k < 5 ? -1 : LOW_BASE - out;
}

/** Ace-to-five lowball (razz): straights and flushes ignored, aces low, best five of n. */
export function evalA5(cards: ArrayLike<Card>, n = cards.length): number {
  counts.fill(0);
  let distinct = 0;
  for (let i = 0; i < n; i++) if (counts[lowRank(cards[i]!)]!++ === 0) distinct++;
  const need = Math.min(5, n);
  if (distinct >= need) {
    let out = 0;
    for (let r = 0, k = 0; r < 13 && k < need; r++) if (counts[r]) {
      out |= 1 << r;
      k++;
    }
    return LOW_BASE - out;
  }
  // Fewer distinct ranks than cards needed: the hand is paired. Fill copies one level at a
  // time (lowest ranks first), which yields the least-paired, lowest holding.
  const take = new Uint8Array(13);
  let left = need;
  for (let level = 1; left > 0; level++) for (let r = 0; r < 13 && left > 0; r++) if (counts[r]! >= level) {
    take[r]!++;
    left--;
  }
  let pairs = 0;
  let trips = 0;
  let quads = 0;
  let key = 0;
  for (let k = 4; k >= 1; k--) for (let r = 12; r >= 0; r--) if (take[r] === k) {
    key = key * 13 + r;
    if (k === 2) pairs++;
    if (k === 3) trips++;
    if (k === 4) quads++;
  }
  const cat = quads ? 5 : trips ? (pairs ? 4 : 3) : pairs; // pair 1, two pair 2, trips 3, boat 4, quads 5
  return LOW_BASE - (cat * 400000 + key);
}

/** Deuce-to-seven lowball: aces high, straights and flushes count against you. */
export function eval27(cards: ArrayLike<Card>, n = cards.length): number {
  let v = evalHigh(cards, n);
  // A-2-3-4-5 is not a straight in this game: it is simply ace high.
  const cat = v >> 20;
  if ((cat === CAT.straight || cat === CAT.straightFlush) && ((v >> 16) & 15) === 3)
    v = ((cat === CAT.straightFlush ? CAT.flush : CAT.high) << 20) | 0xc3210;
  return LOW_BASE - v;
}

const five = new Int32Array(5);

/** Omaha: exactly two from the hand and three from the board. */
export function evalOmaha(hole: ArrayLike<Card>, board: ArrayLike<Card>, low: boolean): number {
  let best = -1;
  const h = hole.length;
  const b = board.length;
  for (let i = 0; i < h - 1; i++) for (let j = i + 1; j < h; j++) {
    five[0] = hole[i]!;
    five[1] = hole[j]!;
    if (low && (lowRank(five[0]) > 7 || lowRank(five[1]) > 7)) continue;
    for (let x = 0; x < b - 2; x++) for (let y = x + 1; y < b - 1; y++) for (let z = y + 1; z < b; z++) {
      five[2] = board[x]!;
      five[3] = board[y]!;
      five[4] = board[z]!;
      const v = low ? evalLow8(five, 5) : eval5(five);
      if (v > best) best = v;
    }
  }
  return best;
}

/** Tight five-card path for Omaha, where 60–100 combinations are scored per hand. */
export function eval5(c: ArrayLike<Card>): number {
  const a = c[0]!, b = c[1]!, d = c[2]!, e = c[3]!, f = c[4]!;
  const mask = (1 << (a >> 2)) | (1 << (b >> 2)) | (1 << (d >> 2)) | (1 << (e >> 2)) | (1 << (f >> 2));
  let m = mask - ((mask >> 1) & 0x5555);
  m = (m & 0x3333) + ((m >> 2) & 0x3333);
  m = (((m + (m >> 4)) & 0x0f0f) * 0x101 >> 8) & 15;
  if (m < 5) return evalHigh(c, 5);
  const s = a & 3;
  const flush = (b & 3) === s && (d & 3) === s && (e & 3) === s && (f & 3) === s;
  const st = STRAIGHT[mask]!;
  if (st >= 0) return ((flush ? CAT.straightFlush : CAT.straight) << 20) | (st << 16);
  return ((flush ? CAT.flush : CAT.high) << 20) | topRanks(mask, 5);
}

export const CATEGORY_NAMES = ['High card', 'Pair', 'Two pair', 'Three of a kind', 'Straight', 'Flush', 'Full house', 'Four of a kind', 'Straight flush'];

/** Category index with short-deck's swap undone, so callers can index CATEGORY_NAMES. */
export function categoryOf(score: number, short = false): number {
  const cat = score >> 20;
  if (short && cat === SHORT_FLUSH) return CAT.flush;
  if (short && cat === SHORT_FULL) return CAT.full;
  return cat;
}

export function describeHigh(score: number, short = false): string {
  const cat = categoryOf(score, short);
  const a = (score >> 16) & 15;
  const b = (score >> 12) & 15;
  switch (cat) {
    case CAT.straightFlush: return a === 12 ? 'Royal flush' : `Straight flush, ${rankWord(a)} high`;
    case CAT.quads: return `Four ${rankWord(a, true)}`;
    case CAT.full: return `Full house, ${rankWord(a, true)} over ${rankWord(b, true)}`;
    case CAT.flush: return `Flush, ${rankWord(a)} high`;
    case CAT.straight: return `Straight, ${rankWord(a)} high`;
    case CAT.trips: return `Three ${rankWord(a, true)}`;
    case CAT.twoPair: return `Two pair, ${rankWord(a, true)} and ${rankWord(b, true)}`;
    case CAT.pair: return `Pair of ${rankWord(a, true)}`;
    default: return `${rankWord(a)[0]!.toUpperCase()}${rankWord(a).slice(1)} high`;
  }
}

/** Reads a low hand the way players say it: "7-5-4-2-A low". */
export function describeLow(score: number, kind: 'a5' | '27' | 'low8'): string {
  if (score < 0) return 'No low';
  const v = LOW_BASE - score;
  if (kind === '27') {
    if (v >> 20) return describeHigh(v);
    return `${[16, 12, 8, 4, 0].map((s) => 'A23456789TJQK'[(((v >> s) & 15) + 1) % 13]).join('-')} low`;
  }
  if (v >= 400000) return ['', 'Pair', 'Two pair', 'Three of a kind', 'Full house', 'Four of a kind'][Math.floor(v / 400000)]!;
  const out: string[] = [];
  for (let r = 12; r >= 0; r--) if (v & (1 << r)) out.push('A23456789TJQK'[r]!);
  return `${out.join('-')} low`;
}
