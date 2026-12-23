import { describe, expect, it } from 'vitest';
import { analyse, judge, odds } from '../../src/core/ai/analysis';
import { decide, rankDiscards } from '../../src/core/ai/bot';
import { drawPolicy } from '../../src/core/ai/draws';
import { solve } from '../../src/core/ai/solver';
import { parseCards } from '../../src/core/cards';
import { coachById, COACHES, hint, isUnlocked } from '../../src/core/coaches';
import { act, type GameState, legal, newGame, startHand, viewFor } from '../../src/core/engine';
import { Rng } from '../../src/core/rng';
import { bubbleFactor, icm } from '../../src/core/tournament';
import { VARIANT_LIST, VARIANTS, type VariantId } from '../../src/core/variants';
import { match } from '../../scripts/calibrate';

const deal = (variant: VariantId, n: number, hole: string, level = 5, seed = 4): GameState => {
  const g = newGame({ variant, mode: 'cash', stakes: { sb: 10, bb: 20, ante: 0 }, startingStack: 2000, rng: Rng.fromSeed(seed), players: Array.from({ length: n }, (_, i) => ({ name: `${i}`, avatar: '', bot: { level, style: 'steady' } })) });
  startHand(g);
  g.seats[g.toAct]!.hole = parseCards(hole);
  return g;
};

describe('percentages', () => {
  // Published heads-up all-in equities against a random hand.
  it.each([['AsAh', 0.852], ['KsQs', 0.634], ['7s2d', 0.346], ['5s5d', 0.603]])('%s wins about %f heads-up', (h, want) => {
    const g = deal('nlhe', 2, h);
    const o = odds(viewFor(g, g.toAct), g.toAct, Rng.fromSeed(1), false);
    const many = Array.from({ length: 12 }, (_, i) => odds(viewFor(g, g.toAct), g.toAct, Rng.fromSeed(i), false).equity);
    expect(many.reduce((a, b) => a + b, 0) / 12).toBeCloseTo(want, 1);
    expect(o.win + o.tie + o.lose).toBeCloseTo(1, 6);
  });
  it('counts outs for a flush draw and prices a call', () => {
    const g = deal('nlhe', 2, 'As9s');
    act(g, { type: 'call' });
    act(g, { type: 'check' });
    g.board = parseCards('Ks7s2d');
    act(g, { type: 'raise', to: 40 });
    const me = g.toAct;
    g.seats[me]!.hole = parseCards('As9s');
    const o = odds(viewFor(g, me), me, Rng.fromSeed(2), true);
    expect(o.need).toBeCloseTo(40 / 120, 3);
    expect(o.outs.filter((c) => (c & 3) === 3).length).toBe(9);
    expect(o.finish.reduce((a, b) => a + b, 0)).toBeCloseTo(1, 6);
  });
});

describe('solver', () => {
  const best = (h: string, n: number) => {
    const g = deal('nlhe', n, h);
    const a = analyse(viewFor(g, g.toAct), g.toAct, Rng.fromSeed(3));
    return a.lines[a.best]!.action.type;
  };
  it('raises aces and folds seven-deuce at a full table', () => {
    expect(best('AsAh', 6)).toBe('raise');
    expect(best('AsKs', 6)).toBe('raise');
    expect(best('7s2d', 6)).toBe('fold');
    expect(best('9s3d', 6)).toBe('fold');
  });
  it('never folds the unbeatable hand on the river', () => {
    const g = deal('nlhe', 2, 'AsKs');
    const me = g.toAct;
    act(g, { type: 'call' });
    g.deck = parseCards('2d3cTsJsQs');
    act(g, { type: 'check' });
    while (g.board.length < 5) act(g, { type: 'check' });
    if (g.toAct === me) act(g, { type: 'check' });
    else act(g, { type: 'raise', to: 40 });
    if (g.phase !== 'bet') return;
    const s = solve(viewFor(g, me), me, Rng.fromSeed(1));
    expect(s.equity).toBeGreaterThan(0.99);
    const fold = s.actions.find((a) => a.type === 'fold')!;
    expect(fold.freq).toBeLessThan(0.02);
    expect(Math.max(...s.actions.map((a) => a.ev))).toBeGreaterThan(0);
  });
  it('mixes to a probability distribution, with folding worth zero', () => {
    const g = deal('plo', 4, 'AsAhKsQh');
    const s = solve(viewFor(g, g.toAct), g.toAct, Rng.fromSeed(5));
    expect(s.actions.reduce((a, x) => a + x.freq, 0)).toBeCloseTo(1, 6);
    expect(s.actions.find((x) => x.type === 'fold')!.ev).toBeCloseTo(0, 9);
  });
});

describe('bots', () => {
  it('make a legal move in every game at every level, from the view alone', () => {
    for (const v of VARIANT_LIST) for (const level of [1, 2, 3, 4, 5]) {
      const rng = Rng.fromSeed(level * 100);
      const g = newGame({ variant: v.id, mode: 'cash', stakes: { sb: 10, bb: 20, ante: 0 }, startingStack: 800, rng, players: Array.from({ length: 3 }, (_, i) => ({ name: `${i}`, avatar: '', bot: { level, style: 'loose' } })) });
      startHand(g);
      while (g.phase === 'bet' || g.phase === 'draw') act(g, decide(viewFor(g, g.toAct), rng));
      expect(g.phase).toBe('done');
    }
  });
  it('cannot be influenced by cards they should not see', () => {
    const g = deal('nlhe', 3, 'JsTs');
    const h = structuredClone(g);
    for (const s of h.seats) if (s.id !== h.toAct) s.hole = parseCards(s.id === 0 ? 'AcAd' : 'KcKd');
    h.deck.reverse();
    expect(decide(viewFor(g, g.toAct), Rng.fromSeed(8))).toEqual(decide(viewFor(h, h.toAct), Rng.fromSeed(8)));
  });
  it('get stronger with difficulty', () => {
    expect(match('lhe', 3, 1, 120, 50).bb100).toBeGreaterThan(0);
    expect(match('lhe', 5, 2, 120, 90).bb100).toBeGreaterThan(0);
  });
});

describe('drawing', () => {
  it('keeps made hands and sensible draws', () => {
    expect(drawPolicy(VARIANTS.draw5, parseCards('AsAdAc2h2d'), 1).n).toBe(0);
    expect(drawPolicy(VARIANTS.draw5, parseCards('AsAd7c5h2d'), 1).n).toBe(3);
    expect(drawPolicy(VARIANTS.draw5, parseCards('As9s7s5s2d'), 1)).toMatchObject({ n: 1 });
    expect(drawPolicy(VARIANTS.td27, parseCards('7s5d4c3h2d'), 3).n).toBe(0);
    expect(drawPolicy(VARIANTS.td27, parseCards('KsKd4c3h2d'), 3).n).toBe(2);
    expect(drawPolicy(VARIANTS.td27, parseCards('6s5d4c3h2d'), 3).n).toBe(1);
  });
  it('search agrees: draw two to 4-3-2, stand pat on the best hand', () => {
    const g = deal('td27', 2, '7s5d4c3h2d');
    act(g, { type: 'call' });
    act(g, { type: 'check' });
    const me = g.toAct;
    g.seats[me]!.hole = parseCards('7s5d4c3h2d');
    expect(rankDiscards(viewFor(g, me), me, Rng.fromSeed(1))[0]!.discard).toEqual([]);
    g.seats[me]!.hole = parseCards('KsKd4c3h2d');
    expect(rankDiscards(viewFor(g, me), me, Rng.fromSeed(1), 200)[0]!.discard).toEqual([0, 1]);
  });
});

describe('coaching', () => {
  it('grades the best line best and a terrible one badly', () => {
    const g = deal('nlhe', 6, 'AsAh');
    const a = analyse(viewFor(g, g.toAct), g.toAct, Rng.fromSeed(2));
    expect(judge(a, a.lines[a.best]!.action).grade).toBe('best');
    const fold = judge(a, { type: 'fold' });
    expect(['mistake', 'blunder']).toContain(fold.grade);
    expect(fold.accuracy).toBeLessThan(judge(a, a.lines[a.best]!.action).accuracy);
  });
  it('matches an in-between bet to the nearest analysed size', () => {
    const g = deal('nlhe', 6, 'AsAh');
    const a = analyse(viewFor(g, g.toAct), g.toAct, Rng.fromSeed(2));
    const sized = a.lines.filter((l) => l.action.type === 'raise');
    expect(judge(a, { type: 'raise', to: sized[0]!.action.to! + 1 }).chosen).toBe(a.lines.indexOf(sized[0]!));
  });
  it('coaches unlock in order of rating and only later ones show the numbers', () => {
    expect(COACHES.map((c) => c.unlock)).toEqual([...COACHES.map((c) => c.unlock)].sort((x, y) => x - y));
    expect(isUnlocked(COACHES[0]!, 0)).toBe(true);
    expect(isUnlocked(COACHES[7]!, 1849)).toBe(false);
    const g = deal('nlhe', 6, 'AsAh');
    expect(legal(g).toCall).toBe(20);
    const a = analyse(viewFor(g, g.toAct), g.toAct, Rng.fromSeed(2));
    expect(hint(coachById('mabel'), a, 'nlhe', 0).showEv).toBe(false);
    expect(hint(coachById('vesna'), a, 'nlhe', 0).showMix).toBe(true);
  });
});

describe('prize-money pressure', () => {
  it('matches a worked ICM example and adds up to the prize pool', () => {
    const e = icm([5000, 3000, 2000], [0.5, 0.3, 0.2]);
    expect(e.reduce((a, b) => a + b, 0)).toBeCloseTo(1, 9);
    expect(e[0]).toBeCloseTo(0.3839, 3);
  });
  it('is worst for a middle stack facing the leader near the money', () => {
    const p = [0.65, 0.35];
    expect(bubbleFactor([5000, 3000, 500], 1, 0, p)).toBeGreaterThan(1.3);
    expect(bubbleFactor([5000, 3000], 1, 0, [1])).toBeCloseTo(1, 6);
  });
});
