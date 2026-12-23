/**
 * Checks that the difficulty ladder is real: neighbouring levels play heads-up cash with
 * every deal played twice, seats swapped, which cancels most card luck.
 * Usage: npm run calibrate [-- variant deals [moods]]
 * With `moods`, both players also carry the feelings of a random opponent who has had a rough or lucky hour.
 */
import { act, newGame, startHand, viewFor } from '../src/core/engine';
import { decide } from '../src/core/ai/bot';
import { newCharacter, newMind, feel, toneOf, FLAT } from '../src/core/mind';
import { OPPONENTS } from '../src/app/opponents';
import { Rng } from '../src/core/rng';
import { VARIANT_LIST, type VariantId } from '../src/core/variants';

export function match(variant: VariantId, a: number, b: number, deals: number, seed: number, moods = false) {
  const diffs: number[] = [];
  for (let d = 0; d < deals; d++) {
    let sum = 0;
    const life = Rng.fromSeed(seed * 7 + d);
    const tones = [0, 1].map(() => {
      if (!moods) return FLAT;
      const o = OPPONENTS[life.int(OPPONENTS.length)]!;
      const c = newCharacter(o.id, o.traits);
      const m = newMind(c, life);
      const x = life.gauss() * 18;
      feel(m, c, { spirits: x, composure: x, confidence: x, energy: -life.int(35) });
      return toneOf(m);
    });
    for (const swap of [false, true]) {
      const lv = swap ? [b, a] : [a, b];
      const g = newGame({ variant, mode: 'cash', stakes: { sb: 10, bb: 20, ante: 0 }, startingStack: 2000, rng: Rng.fromSeed(seed + d), players: lv.map((level, i) => ({ name: `${i}`, avatar: '', bot: { level, style: 'steady' } })) });
      const think = Rng.fromSeed(seed * 31 + d * 2 + (swap ? 1 : 0));
      startHand(g);
      while (g.phase === 'bet' || g.phase === 'draw') act(g, decide(viewFor(g, g.toAct), think, tones[swap ? 1 - g.toAct : g.toAct]));
      sum += (g.seats[swap ? 1 : 0]!.stack - 2000) / 20;
    }
    diffs.push(sum / 2);
  }
  const mean = diffs.reduce((x, y) => x + y, 0) / deals;
  const sd = Math.sqrt(diffs.reduce((x, y) => x + (y - mean) ** 2, 0) / (deals - 1));
  return { bb100: mean * 100, se: (sd / Math.sqrt(deals)) * 100 };
}

if (process.argv[1]?.endsWith('calibrate.ts')) {
  const only = process.argv[2] as VariantId | undefined;
  const deals = Number(process.argv[3] ?? 400);
  const moods = process.argv[4] === 'moods';
  for (const v of VARIANT_LIST) {
    if (only && only !== ('all' as string) && v.id !== only) continue;
    const row = [[2, 1], [3, 2], [4, 3], [5, 4], [5, 3]].map(([a, b]) => {
      const r = match(v.id, a!, b!, deals, 1000, moods);
      return `${a}v${b} ${r.bb100.toFixed(0).padStart(5)}±${r.se.toFixed(0)}`;
    });
    console.log(v.id.padEnd(6), row.join('   '), ' (big blinds per 100 hands)');
  }
}
