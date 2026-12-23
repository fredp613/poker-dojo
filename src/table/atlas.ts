/** Card sheet layout: 52 faces in card order, then three backs. */
export const ATLAS = { cw: 240, ch: 336, cols: 13, rows: 5 } as const;
export const DECKS = [
  { id: 'big', name: 'Large index', kind: 'classic', blurb: 'Big corners, easy to read on a phone.' },
  { id: 'classic', name: 'English pattern', kind: 'classic', blurb: 'The faces most card rooms use.' },
  { id: 'four', name: 'Four colours', kind: 'classic', blurb: 'A colour for each suit, safe for colour-blind eyes.' },
  { id: 'jumbo', name: 'Jumbo', kind: 'classic', blurb: 'Rank and suit only, as large as they go.' },
  { id: 'vintage', name: 'Vintage', kind: 'classic', blurb: 'The English pattern on old, yellowed stock.' },
  { id: 'outlaws', name: 'Most wanted', kind: 'themed', blurb: 'Twelve invented crooks on wanted posters.' },
  { id: 'hoops', name: 'Hardwood ’94', kind: 'themed', blurb: 'Invented hoops stars from a louder decade.' },
  { id: 'rink', name: 'Original ice', kind: 'themed', blurb: 'Old-time hockey, wool sweaters, no helmets.' },
  { id: 'gridiron', name: 'Gridiron', kind: 'themed', blurb: 'Helmets, eye black and mud.' },
  { id: 'pitch', name: 'Golden boot', kind: 'themed', blurb: 'Football from the terraces, scarves included.' },
] as const;
export type DeckStyle = (typeof DECKS)[number]['id'];
export const deckUrl = (d: DeckStyle) => `./art/deck-${d}.webp`;
export const thumbUrl = (d: DeckStyle) => `./art/thumb-${d}.webp`;
export const frameOf = (index: number) => ({ x: (index % ATLAS.cols) * ATLAS.cw, y: Math.floor(index / ATLAS.cols) * ATLAS.ch });
export const BACK = 52;
