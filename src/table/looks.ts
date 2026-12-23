/** The five ways to look at the table, from high above to sitting in the game. */
export type ViewId = 'high' | 'stand' | 'rail' | 'seat' | 'table';

export interface ViewSpec {
  id: ViewId;
  name: string;
  blurb: string;
  /** Camera height above the horizon, radians: [phone, wide screen]. */
  angle: [number, number];
  fov: [number, number];
  /** Half the felt, across and deep. */
  tall: { x: number; z: number };
  wide: { x: number; z: number };
  /** Draw the players as people, seated across from you, instead of portraits around the ring. */
  people: number;
}

export const VIEWS: ViewSpec[] = [
  { id: 'high', name: 'Overhead', blurb: 'High above the table. Everything at a glance.', angle: [1.02, 0.86], fov: [42, 36], tall: { x: 2.35, z: 3.3 }, wide: { x: 4.5, z: 2.6 }, people: 0 },
  { id: 'stand', name: 'Standing', blurb: 'Looking down from behind your chair.', angle: [0.8, 0.66], fov: [46, 38], tall: { x: 2.35, z: 3 }, wide: { x: 4.4, z: 2.5 }, people: 0 },
  { id: 'rail', name: 'On the rail', blurb: 'The whole table, with the players around it.', angle: [0.68, 0.56], fov: [44, 36], tall: { x: 2.55, z: 2.6 }, wide: { x: 4.2, z: 2.3 }, people: 1 },
  { id: 'seat', name: 'In your seat', blurb: 'Lower and closer. You see them react.', angle: [0.5, 0.42], fov: [50, 40], tall: { x: 2.4, z: 2.25 }, wide: { x: 3.7, z: 2 }, people: 1.12 },
  { id: 'table', name: 'Face to face', blurb: 'Eye level, right in the game.', angle: [0.34, 0.29], fov: [58, 44], tall: { x: 2.2, z: 1.95 }, wide: { x: 3.1, z: 1.7 }, people: 1.28 },
];
export const viewById = (id: string) => VIEWS.find((v) => v.id === id) ?? VIEWS[0]!;

export type DesignId = 'dojo' | 'casino' | 'midnight' | 'ruby' | 'lounge' | 'frost' | 'deco' | 'lava' | 'salon' | 'concrete' | 'backroom';

export interface Design {
  id: DesignId;
  name: string;
  /** Felt colours from the middle outwards. */
  felt: [string, string, string];
  rail: string;
  line: string;
  pattern: 'plain' | 'suits' | 'lattice' | 'fans' | 'rings' | 'spray' | 'pinstripe';
  /** Room behind the table. */
  room: [string, string, string];
}

export const DESIGNS: Design[] = [
  { id: 'dojo', name: 'Dojo teal', felt: ['#2b8a7f', '#1f7068', '#134b47'], rail: '#6d3f30', line: '#f6c650', pattern: 'plain', room: ['#46335f', '#2b1e3f', '#21162f'] },
  { id: 'casino', name: 'Casino green', felt: ['#2f9150', '#1f7540', '#114a27'], rail: '#231a16', line: '#fbf7ee', pattern: 'suits', room: ['#5a3a2a', '#33211b', '#211512'] },
  { id: 'midnight', name: 'Midnight', felt: ['#2f4f96', '#213a75', '#131f45'], rail: '#17181f', line: '#8cc7f0', pattern: 'lattice', room: ['#2a3358', '#191e38', '#111428'] },
  { id: 'ruby', name: 'Ruby room', felt: ['#a8323f', '#852432', '#54141f'], rail: '#3b2118', line: '#f6c650', pattern: 'suits', room: ['#54303a', '#331b26', '#22121a'] },
  { id: 'lounge', name: 'Violet lounge', felt: ['#7b53b3', '#5d3b91', '#37215c'], rail: '#c9b48a', line: '#f3a9c0', pattern: 'lattice', room: ['#3c3f6b', '#262847', '#1a1b32'] },
  { id: 'frost', name: 'Frost', felt: ['#7fa3b5', '#5f8499', '#3d5c6e'], rail: '#e9e4da', line: '#fbf7ee', pattern: 'plain', room: ['#4a5f70', '#2d3c49', '#1d2832'] },
  { id: 'deco', name: 'Speakeasy', felt: ['#23765e', '#175443', '#0b3126'], rail: '#1c1613', line: '#e3bf66', pattern: 'fans', room: ['#26463c', '#142a24', '#0b1814'] },
  { id: 'lava', name: 'Disco', felt: ['#d98632', '#b5651f', '#6f3a10'], rail: '#4a2a16', line: '#fdf0d5', pattern: 'rings', room: ['#6d3f24', '#3f2517', '#2a170d'] },
  { id: 'salon', name: 'Onyx salon', felt: ['#3a3a44', '#28282f', '#141418'], rail: '#8a6630', line: '#ebcd90', pattern: 'lattice', room: ['#5a2239', '#30111e', '#1c0811'] },
  { id: 'concrete', name: 'Basement', felt: ['#59636e', '#414a53', '#272d34'], rail: '#17191d', line: '#ff86b7', pattern: 'spray', room: ['#333c47', '#1a1f26', '#0d1015'] },
  { id: 'backroom', name: 'Back room', felt: ['#8a2329', '#64171c', '#360b0e'], rail: '#17120f', line: '#dcd2bc', pattern: 'pinstripe', room: ['#3b3438', '#1f1c1e', '#111011'] },
];
export const designById = (id: string) => DESIGNS.find((d) => d.id === id) ?? DESIGNS[0]!;

/** What a player just did. Colour and shape are the same everywhere it appears. */
export type Signal = 'raise' | 'call' | 'check' | 'fold' | 'allin' | 'win' | 'none';
const NORMAL: Record<Signal, string> = { raise: '#f6c650', call: '#8cc7f0', check: '#fbf7ee', fold: '#6b5a86', allin: '#ff6a4d', win: '#7fd0ae', none: '#000000' };
/** From the Okabe-Ito palette, which stays distinct for all common kinds of colour blindness. */
const SAFE: Record<Signal, string> = { ...NORMAL, raise: '#f0e442', call: '#56b4e9', allin: '#d55e00', win: '#ffffff' };
export const SIGNAL_COLOR: Record<Signal, string> = { ...NORMAL };
export const setSignalColors = (safe: boolean) => void Object.assign(SIGNAL_COLOR, safe ? SAFE : NORMAL);

export type CardSize = 's' | 'm' | 'l' | 'xl';
/** Your hand, and the cards on the table. */
export const CARD_SIZES: Record<CardSize, { name: string; hand: number; board: number }> = {
  s: { name: 'Small', hand: 0.78, board: 0.94 }, m: { name: 'Medium', hand: 1, board: 1.08 }, l: { name: 'Large', hand: 1.2, board: 1.17 }, xl: { name: 'Huge', hand: 1.42, board: 1.24 },
};
