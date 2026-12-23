import { describe, expect, it } from 'vitest';
// @ts-expect-error pokersolver has no types
import solver from 'pokersolver';
import { cardToString, newDeck, parseCards } from '../../src/core/cards';
import { categoryOf, describeHigh, eval27, eval5, evalA5, evalHigh, evalLow8, evalOmaha } from '../../src/core/eval';
import { Rng } from '../../src/core/rng';

const hi = (s: string, short = false) => evalHigh(parseCards(s), undefined, short);

describe('high hands', () => {
  it('gives the exact number of each category over all 2,598,960 five-card hands', () => {
    const n = new Array(9).fill(0);
    const c = [0, 0, 0, 0, 0];
    let mismatched = 0;
    for (let a = 0; a < 48; a++) for (let b = a + 1; b < 49; b++) for (let d = b + 1; d < 50; d++) for (let e = d + 1; e < 51; e++) for (let f = e + 1; f < 52; f++) {
      c[0] = a; c[1] = b; c[2] = d; c[3] = e; c[4] = f;
      const v = evalHigh(c, 5);
      n[v >> 20]++;
      if (eval5(c) !== v) mismatched++;
    }
    expect(n).toEqual([1302540, 1098240, 123552, 54912, 10200, 5108, 3744, 624, 40]);
    expect(mismatched).toBe(0);
  });

  it('agrees with the independent pokersolver library on 20,000 seven-card match-ups', () => {
    const rng = Rng.fromSeed(11);
    let bad = 0;
    for (let i = 0; i < 20_000; i++) {
      const d = rng.shuffle(newDeck());
      const board = d.slice(0, 5);
      const [x, y] = [[...board, d[5]!, d[6]!], [...board, d[7]!, d[8]!]];
      const [sx, sy] = [x, y].map((h) => solver.Hand.solve(h.map(cardToString)));
      const win = solver.Hand.winners([sx, sy]);
      const theirs = win.length === 2 ? 0 : win[0] === sx ? 1 : -1;
      if (Math.sign(evalHigh(x) - evalHigh(y)) !== theirs) bad++;
    }
    expect(bad).toBe(0);
  });

  it('breaks ties on kickers and plays the board', () => {
    expect(hi('AsAdKc9h2d')).toBeGreaterThan(hi('AhAcQc9d2s'));
    expect(hi('2c3cTsJsQsKsAs')).toBe(hi('4d5dTsJsQsKsAs'));
    expect(hi('5h4d3c2sAh')).toBeLessThan(hi('6h5d4c3s2h'));
    expect(hi('KsKdKc2s2d9h9c')).toBe(hi('KsKdKc9h9c3s4d'));
  });
  it('names hands plainly', () => {
    expect(describeHigh(hi('TsJsQsKsAs'))).toBe('Royal flush');
    expect(describeHigh(hi('6s6d6c2h2s'))).toBe('Full house, sixes over deuces');
    expect(describeHigh(hi('9s7d5c4h2s'))).toBe('Nine high');
  });
});

describe('short deck', () => {
  it('ranks a flush above a full house, and A-6-7-8-9 as a straight', () => {
    expect(hi('AsKs9s8s6s', true)).toBeGreaterThan(hi('AsAdAcKhKd', true));
    expect(hi('AsKs9s8s6s')).toBeLessThan(hi('AsAdAcKhKd'));
    const wheel = hi('As6d7c8h9s', true);
    expect(categoryOf(wheel, true)).toBe(4);
    expect(wheel).toBeLessThan(hi('6d7c8h9sTs', true));
    expect(categoryOf(hi('AsKs9s8s6s', true), true)).toBe(5);
  });
});

describe('low hands', () => {
  const a5 = (s: string) => evalA5(parseCards(s));
  const td = (s: string) => eval27(parseCards(s));
  const l8 = (s: string) => evalLow8(parseCards(s));
  it('razz: the wheel is best and straights do not hurt', () => {
    expect(a5('Ah2h3h4h5h')).toBeGreaterThan(a5('Ah2c3d4s6h'));
    expect(a5('Kh2c3d4s6h')).toBeGreaterThan(a5('AhAc2d3s4h'));
    expect(a5('AhAc2d3s4h')).toBeGreaterThan(a5('2h2cAd3s4h'));
    expect(a5('AhAcAd2s2h')).toBeGreaterThan(a5('AhAcAdAs2h'));
    expect(a5('KhKcAd2s3h4c5d')).toBe(a5('Ah2h3c4d5s'));
  });
  it('2-7: number one is 7-5-4-3-2, aces are high, straights and flushes are bad', () => {
    expect(td('7h5c4d3s2h')).toBeGreaterThan(td('7h6c4d3s2h'));
    expect(td('7h5c4d3s2h')).toBeGreaterThan(td('7h5h4h3h2h'));
    expect(td('Kh5c4d3s2h')).toBeGreaterThan(td('Ah5c4d3s2h'));
    expect(td('Ah5c4d3s2h')).toBeGreaterThan(td('2h2c4d3s7h'));
    expect(td('Ah5c4d3s2h')).toBeGreaterThan(td('6h5c4d3s2h'));
  });
  it('hi-lo: needs five ranks of eight or lower', () => {
    expect(l8('Ah2c3d4s9h')).toBe(-1);
    expect(l8('AhAc3d4s8h')).toBe(-1);
    expect(l8('Ah2c3d4s5h')).toBeGreaterThan(l8('Ah2c3d4s6h'));
    expect(l8('7h6c5d4s3h')).toBeGreaterThan(l8('8h4c3d2sAh'));
  });
});

describe('omaha', () => {
  it('uses exactly two hole cards', () => {
    // Four spades on board and one in hand is no flush.
    const v = evalOmaha(parseCards('AsKdQhJc'), parseCards('2s5s8s9sTd'), false);
    expect(v >> 20).toBeLessThan(5);
    const naive = evalHigh(parseCards('AsKdQhJc2s5s8s9sTd'));
    expect(naive >> 20).toBe(5);
    // Quads in hand are only a pair.
    expect(evalOmaha(parseCards('AsAdAhAc'), parseCards('2s5d8c9hTd'), false) >> 20).toBe(1);
  });
  it('can use different pairs for high and low', () => {
    const hole = parseCards('Ah2hKsKd');
    const board = parseCards('3c4d8sKhQc');
    expect(evalOmaha(hole, board, false) >> 20).toBe(3);
    expect(evalOmaha(hole, board, true)).toBeGreaterThan(0);
  });
});
