/** Card sheet layout: 52 faces in card order, then three backs. */
export const ATLAS = { cw: 200, ch: 280, cols: 13, rows: 5 } as const;
export type DeckStyle = 'big' | 'four' | 'classic';
export const deckUrl = (d: DeckStyle) => `./art/deck-${d}.webp`;
export const frameOf = (index: number) => ({ x: (index % ATLAS.cols) * ATLAS.cw, y: Math.floor(index / ATLAS.cols) * ATLAS.ch });
export const BACK = 52;
