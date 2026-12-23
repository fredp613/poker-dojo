import type { Card } from './cards';
import { describeHigh, describeLow, eval27, evalA5, evalHigh, evalLow8, evalOmaha } from './eval';

export type VariantId = 'nlhe' | 'plo' | 'plo8' | 'short' | 'lhe' | 'stud' | 'razz' | 'plo5' | 'draw5' | 'td27';
export type Structure = 'NL' | 'PL' | 'FL';
export type Family = 'community' | 'stud' | 'draw';

export interface Variant {
  id: VariantId;
  name: string;
  short: string;
  family: Family;
  structure: Structure;
  deck: 'full' | 'short';
  rank: 'high' | 'short' | 'a5' | '27';
  omaha: boolean;
  hiLo: boolean;
  /** Cards dealt to each player before the first bet. */
  hole: number;
  /** Betting-round names, in order. */
  streets: string[];
  draws: number;
  blurb: string;
  rules: string[];
}

const COMMUNITY = ['Preflop', 'Flop', 'Turn', 'River'];
const STUD = ['Third street', 'Fourth street', 'Fifth street', 'Sixth street', 'Seventh street'];
const base = { family: 'community' as const, deck: 'full' as const, rank: 'high' as const, omaha: false, hiLo: false, hole: 2, streets: COMMUNITY, draws: 0 };

export const VARIANTS: Record<VariantId, Variant> = {
  nlhe: {
    ...base, id: 'nlhe', name: "No-Limit Hold'em", short: 'NLHE', structure: 'NL',
    blurb: 'Two cards, five on the board, any bet up to your stack.',
    rules: ['Make the best five-card hand from your two cards and the board.', 'You can bet any amount up to everything in front of you.'],
  },
  plo: {
    ...base, id: 'plo', name: 'Pot-Limit Omaha', short: 'PLO', structure: 'PL', omaha: true, hole: 4,
    blurb: 'Four cards, and you must use exactly two.',
    rules: ['Use exactly two of your four cards with exactly three from the board.', 'The biggest bet allowed is the size of the pot.'],
  },
  plo8: {
    ...base, id: 'plo8', name: 'Omaha Hi-Lo', short: 'PLO8', structure: 'PL', omaha: true, hiLo: true, hole: 4,
    blurb: 'The best high hand and the best low hand split the pot.',
    rules: ['Half the pot goes to the best high hand, half to the best low.', 'A low needs five different ranks, eight or under. With no low, high takes it all.', 'Use exactly two hole cards for each half; they can be different pairs.'],
  },
  short: {
    ...base, id: 'short', name: "Short Deck Hold'em", short: '6+', structure: 'NL', deck: 'short', rank: 'short',
    blurb: 'Twos to fives removed. A flush beats a full house.',
    rules: ['The deck has 36 cards, sixes and up.', 'A flush beats a full house, and A-6-7-8-9 is a straight.', 'Everyone antes and the button posts a blind.'],
  },
  lhe: {
    ...base, id: 'lhe', name: "Limit Hold'em", short: 'LHE', structure: 'FL',
    blurb: 'Fixed bet sizes, up to four bets a round.',
    rules: ["Hold'em with fixed bets: one unit preflop and on the flop, two on the turn and river.", 'Each round is capped at a bet and three raises.'],
  },
  stud: {
    ...base, id: 'stud', name: 'Seven-Card Stud', short: 'Stud', family: 'stud', structure: 'FL', hole: 3, streets: STUD,
    blurb: 'No board. Four of your seven cards are face up.',
    rules: ['Everyone antes. The lowest card showing must bring it in.', 'You get seven cards, four face up. Your best five play.', 'From fourth street, the best hand showing acts first.'],
  },
  razz: {
    ...base, id: 'razz', name: 'Razz', short: 'Razz', family: 'stud', structure: 'FL', rank: 'a5', hole: 3, streets: STUD,
    blurb: 'Stud upside down: the lowest hand wins.',
    rules: ['The best hand is A-2-3-4-5. Straights and flushes do not count against you.', 'The highest card showing brings it in.', 'From fourth street, the lowest hand showing acts first.'],
  },
  plo5: {
    ...base, id: 'plo5', name: 'Five-Card Omaha', short: 'PLO5', structure: 'PL', omaha: true, hole: 5,
    blurb: 'Omaha with a fifth card and far bigger draws.',
    rules: ['Use exactly two of your five cards with exactly three from the board.', 'The biggest bet allowed is the size of the pot.'],
  },
  draw5: {
    ...base, id: 'draw5', name: 'Five-Card Draw', short: 'Draw', family: 'draw', structure: 'NL', hole: 5, streets: ['Before the draw', 'After the draw'], draws: 1,
    blurb: 'Five hidden cards, one chance to swap.',
    rules: ['You get five cards nobody else can see.', 'After a betting round, swap as many as you like, then bet once more.'],
  },
  td27: {
    ...base, id: 'td27', name: '2-7 Triple Draw', short: '2-7 TD', family: 'draw', structure: 'FL', rank: '27', hole: 5, draws: 3,
    streets: ['Before the draw', 'First draw', 'Second draw', 'Third draw'],
    blurb: 'Lowest hand wins, with three draws to get there.',
    rules: ['The best hand is 7-5-4-3-2 with mixed suits.', 'Aces are high, and straights and flushes count against you.', 'There are three draws and four betting rounds.'],
  },
};

export const VARIANT_LIST = Object.values(VARIANTS);

export interface HandValue {
  hi: number;
  /** -1 when there is no qualifying low, or the game has no low half. */
  lo: number;
}

const buf = new Int32Array(12);

/** Main score for a hand. Higher always wins, including in lowball games. */
export function hiValue(v: Variant, hole: ArrayLike<Card>, board: ArrayLike<Card>): number {
  if (v.omaha && board.length >= 3) return evalOmaha(hole, board, false);
  let n = 0;
  for (let i = 0; i < hole.length; i++) buf[n++] = hole[i]!;
  for (let i = 0; i < board.length; i++) buf[n++] = board[i]!;
  if (v.rank === 'a5') return evalA5(buf, n);
  if (v.rank === '27') return eval27(buf, n);
  return evalHigh(buf, n, v.rank === 'short');
}

export const loValue = (v: Variant, hole: ArrayLike<Card>, board: ArrayLike<Card>): number =>
  !v.hiLo || board.length < 3 ? -1 : v.omaha ? evalOmaha(hole, board, true) : evalLow8([...Array.from(hole), ...Array.from(board)]);

export const handValue = (v: Variant, hole: ArrayLike<Card>, board: ArrayLike<Card>): HandValue => ({
  hi: hiValue(v, hole, board),
  lo: loValue(v, hole, board),
});

export function describeHand(v: Variant, hole: Card[], board: Card[]): string {
  const val = handValue(v, hole, board);
  if (v.rank === 'a5') return describeLow(val.hi, 'a5');
  if (v.rank === '27') return describeLow(val.hi, '27');
  if (v.omaha && board.length < 3) return '';
  const hi = describeHigh(val.hi, v.rank === 'short');
  return v.hiLo && val.lo >= 0 ? `${hi}; ${describeLow(val.lo, 'low8')}` : hi;
}
