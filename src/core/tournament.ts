export interface Stakes {
  sb: number;
  bb: number;
  ante: number;
}

const LEVELS: [number, number, number][] = [
  [10, 20, 0], [15, 30, 0], [25, 50, 0], [50, 100, 0], [75, 150, 20], [100, 200, 25], [150, 300, 40], [200, 400, 50],
  [300, 600, 75], [400, 800, 100], [600, 1200, 150], [1000, 2000, 250], [1500, 3000, 400], [2000, 4000, 500],
];

export function levelAt(i: number): Stakes {
  const over = Math.max(0, i - (LEVELS.length - 1));
  const [sb, bb, ante] = LEVELS[Math.min(i, LEVELS.length - 1)]!;
  const k = 2 ** over;
  return { sb: sb * k, bb: bb * k, ante: ante * k };
}

/** Share of the prize pool by finishing place. */
export function payouts(players: number): number[] {
  if (players <= 2) return [1];
  if (players <= 4) return [0.65, 0.35];
  return [0.5, 0.3, 0.2];
}

/** Independent Chip Model (Malmuth–Harville): each stack's share of the prize pool. */
export function icm(stacks: number[], prizes: number[]): number[] {
  const out = stacks.map(() => 0);
  const walk = (left: number[], total: number, place: number, p: number) => {
    if (place >= prizes.length || total <= 0) return;
    for (const i of left) {
      const q = (p * stacks[i]!) / total;
      if (q === 0) continue;
      out[i]! += q * prizes[place]!;
      walk(left.filter((x) => x !== i), total - stacks[i]!, place + 1, q);
    }
  };
  const idx = stacks.map((_, i) => i).filter((i) => stacks[i]! > 0);
  walk(idx, stacks.reduce((a, b) => a + b, 0), 0, 1);
  return out;
}

/**
 * How much more losing an all-in hurts than winning it helps. 1 in a cash game; higher
 * near the money, which is why calling ranges tighten on a tournament bubble.
 */
export function bubbleFactor(stacks: number[], me: number, foe: number, prizes: number[]): number {
  const eff = Math.min(stacks[me]!, stacks[foe]!);
  if (eff <= 0) return 1;
  const now = icm(stacks, prizes)[me]!;
  const shift = (d: number) => {
    const s = [...stacks];
    s[me]! += d;
    s[foe]! -= d;
    return icm(s, prizes)[me]!;
  };
  const gain = shift(eff) - now;
  const loss = now - shift(-eff);
  return gain > 1e-9 ? Math.min(3, Math.max(1, loss / gain)) : 1;
}
