/** A card is an integer 0..51: rank = card >> 2 (0 = deuce … 12 = ace), suit = card & 3 (clubs, diamonds, hearts, spades). */
export type Card = number;

export const RANKS = '23456789TJQKA';
export const SUITS = 'cdhs';
export const SUIT_NAMES = ['clubs', 'diamonds', 'hearts', 'spades'] as const;
export const SUIT_GLYPHS = ['♣', '♦', '♥', '♠'] as const;
const RANK_WORDS = ['deuce', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'jack', 'queen', 'king', 'ace'];

export const rankOf = (c: Card) => c >> 2;
export const suitOf = (c: Card) => c & 3;
export const makeCard = (rank: number, suit: number): Card => (rank << 2) | suit;

export function cardToString(c: Card): string {
  return RANKS[c >> 2]! + SUITS[c & 3]!;
}

export function cardLabel(c: Card): string {
  return `${RANK_WORDS[c >> 2]} of ${SUIT_NAMES[c & 3]}`;
}

export function parseCard(s: string): Card {
  const r = RANKS.indexOf(s[0]!.toUpperCase());
  const u = SUITS.indexOf(s[1]!.toLowerCase());
  if (r < 0 || u < 0 || s.length !== 2) throw new Error(`Bad card: ${s}`);
  return makeCard(r, u);
}

/** Parse "AsKd 7h" or "As Kd 7h" into cards. */
export function parseCards(s: string): Card[] {
  return (s.replace(/\s+/g, '').match(/../g) ?? []).map(parseCard);
}

export const rankWord = (r: number, plural = false) =>
  plural ? (r === 4 ? 'sixes' : RANK_WORDS[r] + 's') : RANK_WORDS[r]!;

export function newDeck(kind: 'full' | 'short' = 'full'): Card[] {
  const out: Card[] = [];
  for (let r = kind === 'short' ? 4 : 0; r < 13; r++) for (let s = 0; s < 4; s++) out.push(makeCard(r, s));
  return out;
}
