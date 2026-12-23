import type { Style } from '../core/ai/bot';

/** The cast. A player's style shifts how they play within a difficulty level. */
export const OPPONENTS: { id: string; name: string; style: Style; tag: string }[] = [
  { id: 'dot', name: 'Dot', style: 'tight', tag: 'Waits for hands' },
  { id: 'remy', name: 'Rémy', style: 'loose', tag: 'Plays plenty of them' },
  { id: 'sunny', name: 'Sunny', style: 'fierce', tag: 'Likes to raise' },
  { id: 'walt', name: 'Walt', style: 'steady', tag: 'By the book' },
  { id: 'noor', name: 'Noor', style: 'fierce', tag: 'Puts you to the test' },
  { id: 'gus', name: 'Gus', style: 'loose', tag: 'Hates folding' },
  { id: 'ines', name: 'Inês', style: 'steady', tag: 'Hard to rattle' },
  { id: 'kofi', name: 'Kofi', style: 'tight', tag: 'Rarely bluffs' },
  { id: 'bea', name: 'Bea', style: 'fierce', tag: 'Smells weakness' },
  { id: 'lars', name: 'Lars', style: 'steady', tag: 'Patient' },
];
