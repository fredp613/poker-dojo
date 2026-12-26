import type { Mood } from '../core/mind';
import type { CardSize, DesignId, Signal, ViewId } from './looks';

/** Where an object sits, in table units: roughly 30 cm each. */
export interface Pose {
  x: number;
  y: number;
  /** Height above the felt. */
  z: number;
  /** Rotation in the plane of the table, radians. */
  rot: number;
  /** 0 = face down, 1 = face up. */
  flip: number;
  /** Tilt towards the player, radians. */
  tilt: number;
  s: number;
  a: number;
}

export const pose = (p: Partial<Pose>): Pose => ({ x: 0, y: 0, z: 0, rot: 0, flip: 0, tilt: 0, s: 1, a: 1, ...p });
export const mix = (a: Pose, b: Pose, t: number): Pose => ({
  x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t, z: a.z + (b.z - a.z) * t, rot: a.rot + (b.rot - a.rot) * t,
  flip: a.flip + (b.flip - a.flip) * t, tilt: a.tilt + (b.tilt - a.tilt) * t, s: a.s + (b.s - a.s) * t, a: a.a + (b.a - a.a) * t,
});

export interface CardSpot {
  seat: number;
  index: number;
  count: number;
  hero: boolean;
  /** Shown at the end of a hand, so drawn larger. */
  shown: boolean;
  up: boolean;
}

export interface Layout {
  deck: Pose;
  muck: Pose;
  pot: Pose;
  board(i: number): Pose;
  card(c: CardSpot): Pose;
  bet(seat: number): Pose;
  /** Where a seat's chips come from and go to. */
  bank(seat: number): Pose;
  button(seat: number): Pose;
  /** How high thrown objects arc. */
  arc: number;
}

/** One renderable thing, owned by a stage. */
export interface Thing {
  place(p: Pose): void;
  face?(card: number): void;
  chips?(amount: number, bb: number): void;
  /** Safe to call twice; a removed thing ignores later moves. */
  remove(): unknown;
}

export interface Stage {
  readonly canvas: HTMLCanvasElement;
  /** True when players are drawn as people, so name tags need no portrait. */
  readonly people: boolean;
  setView(v: ViewId): void;
  setDesign(d: DesignId): void;
  /** Takes effect at the next resize. */
  setCardSize(s: CardSize): void;
  /** How a player feels, shown on their face when they are drawn as a person. */
  mood(spot: number, m: Mood | null): void;
  /** Who sits where, by portrait id; null leaves the seat empty. Index 0 is the player. */
  seatPeople(ids: (string | null)[]): void;
  /** Light up a seat and act out what its player did. `quiet` sets the state without the motion. */
  signal(spot: number, s: Signal, quiet?: boolean): void;
  turn(spot: number): void;
  /** Where the top edge of your cards is on screen. */
  readonly heroTop: number;
  /** Width of one of your cards on screen, in CSS pixels. */
  readonly heroWidth: number;
  layout: Layout;
  resize(w: number, h: number, seats: number, hole: number): void;
  card(): Thing;
  chips(): Thing;
  button(): Thing;
  /** Screen position, in CSS pixels, of a seat's name plate and of the bet and pot labels. */
  plate(seat: number): { x: number; y: number };
  project(p: Pose): { x: number; y: number };
  render(): void;
  setBack(i: number): void;
  destroy(): void;
}

/** Evenly spaced seats around the table; seat 0 is the player, at the bottom. */
export function seatAngle(i: number, n: number): number {
  // With four players the side seats would sit level with the board, so lift them above it.
  if (n === 4 && i % 2) return Math.PI * (i === 1 ? 1.13 : 1.87);
  // A full table leaves room for your own cards: the rest share the ring from beside them.
  if (n > 6 && i > 0) {
    const gap = Math.PI * 0.34;
    return Math.PI / 2 + gap + ((i - 1) * (2 * Math.PI - 2 * gap)) / (n - 2);
  }
  return Math.PI / 2 + (i * 2 * Math.PI) / n;
}

/** Break an amount into at most `max` chips, largest first. Values scale with the big blind. */
export function breakChips(amount: number, bb: number, max = 9): number[] {
  const unit = Math.max(1, bb / 2);
  const values = [100, 25, 5, 2, 1].map((k) => k * unit);
  const out: number[] = [];
  let left = amount;
  values.forEach((v, i) => {
    while (left >= v && out.length < max) {
      out.push(i);
      left -= v;
    }
  });
  if (!out.length && amount > 0) out.push(4);
  return out;
}

export const CHIP_COLORS = [
  { base: '#2b1e3f', spot: '#f6c650' },
  { base: '#2f7f5f', spot: '#fbf7ee' },
  { base: '#d8503a', spot: '#fbf7ee' },
  { base: '#4f8fc4', spot: '#fbf7ee' },
  { base: '#fbf7ee', spot: '#6b5a86' },
];
