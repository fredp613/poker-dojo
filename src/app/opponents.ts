import type { Style } from '../core/ai/bot';
import type { Traits } from '../core/mind';

/** The cast. A player's style shifts how they play within a difficulty level. */
export const OPPONENTS: { id: string; name: string; style: Style; tag: string; bio: string; traits: Traits }[] = [
  { id: 'dot', name: 'Dot', style: 'tight', tag: 'Waits for hands', bio: 'Retired librarian. Can wait longer than you can.', traits: { o: 0.2, c: 0.7, e: -0.5, a: 0.4, n: -0.1 } },
  { id: 'remy', name: 'Rémy', style: 'loose', tag: 'Plays plenty of them', bio: 'Pastry chef. Plays the way he flirts: often.', traits: { o: 0.6, c: -0.5, e: 0.7, a: 0.5, n: 0.1 } },
  { id: 'sunny', name: 'Sunny', style: 'fierce', tag: 'Likes to raise', bio: 'Surf instructor. Everything is a wave to be ridden.', traits: { o: 0.4, c: -0.3, e: 0.9, a: 0.5, n: -0.3 } },
  { id: 'walt', name: 'Walt', style: 'steady', tag: 'By the book', bio: 'Piano tuner. Notices when something is off.', traits: { o: 0.1, c: 0.8, e: -0.3, a: 0.2, n: -0.4 } },
  { id: 'noor', name: 'Noor', style: 'fierce', tag: 'Puts you to the test', bio: 'Trial lawyer. Has never lost an argument quietly.', traits: { o: 0.2, c: 0.5, e: 0.6, a: -0.7, n: 0.2 } },
  { id: 'gus', name: 'Gus', style: 'loose', tag: 'Hates folding', bio: 'Tow-truck driver. Folding feels like giving up.', traits: { o: -0.4, c: -0.5, e: 0.4, a: -0.2, n: 0.8 } },
  { id: 'ines', name: 'Inês', style: 'steady', tag: 'Hard to rattle', bio: 'Night-shift surgeon. Nothing here scares her.', traits: { o: 0.1, c: 0.6, e: 0, a: 0.2, n: -0.8 } },
  { id: 'kofi', name: 'Kofi', style: 'tight', tag: 'Rarely bluffs', bio: 'Accountant. Adds up everyone’s chips out loud.', traits: { o: -0.1, c: 0.8, e: -0.4, a: 0.3, n: 0.5 } },
  { id: 'bea', name: 'Bea', style: 'fierce', tag: 'Smells weakness', bio: 'Escape-room designer. Loves watching you squirm.', traits: { o: 0.9, c: 0.1, e: 0.4, a: -0.4, n: 0.1 } },
  { id: 'lars', name: 'Lars', style: 'steady', tag: 'Patient', bio: 'Lighthouse keeper. Talks to the ocean, and it answers.', traits: { o: 0.8, c: 0.3, e: -0.8, a: 0.3, n: -0.2 } },
];

export const opponentById = (id: string) => OPPONENTS.find((o) => o.id === id);
