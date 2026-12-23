import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { parseCards } from '../../src/core/cards';
import { act, type Action, type GameEvent, type GameState, legal, newGame, reload, sidePots, startHand, viewFor } from '../../src/core/engine';
import { Rng } from '../../src/core/rng';
import { levelAt } from '../../src/core/tournament';
import { VARIANT_LIST, type VariantId } from '../../src/core/variants';

const table = (variant: VariantId, n: number, o: Partial<Parameters<typeof newGame>[0]> = {}) =>
  newGame({ variant, mode: 'cash', stakes: { sb: 10, bb: 20, ante: 0 }, startingStack: 1000, rng: Rng.fromSeed(1), players: Array.from({ length: n }, (_, i) => ({ name: `P${i}`, avatar: '', bot: null })), ...o });

const chips = (g: GameState) => g.seats.reduce((a, s) => a + s.stack, 0) + (g.phase === 'bet' || g.phase === 'draw' ? g.seats.reduce((a, s) => a + s.total, 0) : 0);

function randomAction(g: GameState, rng: Rng): Action {
  const L = legal(g);
  if (L.phase === 'draw') return { type: 'draw', discard: [0, 1, 2, 3, 4].filter(() => rng.next() < 0.5) };
  const x = rng.next();
  if (L.canRaise && x < 0.35) return { type: 'raise', to: L.minTo + rng.int(L.maxTo - L.minTo + 1) };
  if (L.canCheck) return { type: 'check' };
  return x < 0.82 ? { type: 'call' } : { type: 'fold' };
}

describe('every game, played at random', () => {
  for (const v of VARIANT_LIST) {
    it(`${v.name}: chips are conserved, no card appears twice, every tournament ends`, () => {
      fc.assert(fc.property(fc.integer(), fc.integer({ min: 2, max: 6 }), (seed, n) => {
        const rng = Rng.fromSeed(seed);
        const g = table(v.id, n, { mode: 'tournament', stakes: undefined, startingStack: 600 + rng.int(900), handsPerLevel: 2, rng });
        const total = chips(g);
        let steps = 0;
        while (g.phase !== 'over') {
          startHand(g);
          while (g.phase === 'bet' || g.phase === 'draw') {
            if (++steps > 20_000) throw new Error('endless');
            act(g, randomAction(g, rng));
            if (chips(g) !== total) throw new Error('chips changed');
            const seen = [...g.board, ...g.deck, ...g.seats.filter((s) => !s.folded).flatMap((s) => s.hole)];
            if (new Set(seen).size !== seen.length) throw new Error('duplicate card');
            if (g.seats.some((s) => s.stack < 0)) throw new Error('negative stack');
          }
        }
        expect(g.seats.map((s) => s.place).sort()).toEqual(Array.from({ length: n }, (_, i) => i + 1));
        expect(g.seats.find((s) => s.place === 1)!.stack).toBe(total);
      }), { numRuns: 25 });
    });
  }
  it('survives a trip through JSON at any point and plays on identically', () => {
    const g = table('td27', 4);
    startHand(g);
    const rng = Rng.fromSeed(9);
    for (let i = 0; i < 3; i++) act(g, randomAction(g, rng));
    const h = JSON.parse(JSON.stringify(g)) as GameState;
    const [r1, r2] = [Rng.fromSeed(3), Rng.fromSeed(3)];
    while (g.phase === 'bet' || g.phase === 'draw') act(g, randomAction(g, r1));
    while (h.phase === 'bet' || h.phase === 'draw') act(h, randomAction(h, r2));
    expect(h).toEqual(g);
  });
});

describe('betting rules', () => {
  it('heads-up: the button posts the small blind, acts first preflop and last after', () => {
    const g = table('nlhe', 2);
    startHand(g);
    expect(g.seats[g.button]!.bet).toBe(10);
    expect(g.toAct).toBe(g.button);
    act(g, { type: 'call' });
    expect(g.toAct).not.toBe(g.button);
    act(g, { type: 'check' });
    expect(g.board).toHaveLength(3);
    expect(g.toAct).not.toBe(g.button);
  });
  it('the big blind gets an option when everyone just calls', () => {
    const g = table('nlhe', 3);
    startHand(g);
    act(g, { type: 'call' });
    act(g, { type: 'call' });
    expect(g.street).toBe(0);
    expect(legal(g)).toMatchObject({ canCheck: true, canRaise: true, minTo: 40 });
  });
  it('a raise must be at least the size of the last one', () => {
    const g = table('nlhe', 3);
    startHand(g);
    act(g, { type: 'raise', to: 100 });
    expect(legal(g).minTo).toBe(180);
    expect(() => act(g, { type: 'raise', to: 150 })).toThrow();
  });
  it('a short all-in does not reopen raising for players who already acted', () => {
    const g = table('nlhe', 3);
    startHand(g);
    const [a, b, c] = [g.toAct, (g.toAct + 1) % 3, (g.toAct + 2) % 3];
    g.seats[c]!.stack = 110; // the big blind has 130 in all
    act(g, { type: 'raise', to: 100 });
    act(g, { type: 'call' });
    act(g, { type: 'raise', to: 130 });
    expect(g.toAct).toBe(a);
    expect(legal(g)).toMatchObject({ canRaise: false, toCall: 30 });
    act(g, { type: 'call' });
    expect(g.toAct).toBe(b);
    expect(legal(g).canRaise).toBe(false);
  });
  it('pot limit caps a raise at the pot after calling', () => {
    const g = table('plo', 3);
    startHand(g);
    expect(legal(g).maxTo).toBe(70); // call 20, pot is 50, raise by 50
  });
  it('fixed limit allows a bet and three raises', () => {
    const g = table('lhe', 3);
    startHand(g);
    for (const to of [40, 60, 80]) {
      expect(legal(g)).toMatchObject({ minTo: to, maxTo: to });
      act(g, { type: 'raise', to });
    }
    expect(legal(g).canRaise).toBe(false);
  });
  it('fixed limit doubles the bet on the turn', () => {
    const g = table('lhe', 2);
    startHand(g);
    act(g, { type: 'call' });
    act(g, { type: 'check' });
    expect(legal(g).minTo).toBe(20);
    act(g, { type: 'check' });
    act(g, { type: 'check' });
    expect(legal(g).minTo).toBe(40);
  });
  it('returns the part of a bet nobody could call', () => {
    const g = table('nlhe', 2);
    startHand(g);
    const other = 1 - g.toAct;
    g.seats[other]!.stack = 180;
    act(g, { type: 'raise', to: 1000 });
    const ev = act(g, { type: 'call' });
    expect(ev.find((e): e is Extract<GameEvent, { t: 'refund' }> => e.t === 'refund')?.amount).toBe(800);
  });
  it('refuses out-of-range and impossible actions', () => {
    const g = table('nlhe', 3);
    startHand(g);
    expect(() => act(g, { type: 'check' })).toThrow();
    expect(() => act(g, { type: 'raise', to: 99999 })).toThrow();
    expect(() => act(g, { type: 'raise', to: 60.5 })).toThrow();
    expect(() => act(g, { type: 'draw', discard: [] })).toThrow();
  });
});

describe('stud and draw', () => {
  const rig = (id: VariantId, ups: string[]) => {
    // Find a deal with the up cards we want by trying seeds.
    for (let seed = 0; seed < 200_000; seed++) {
      const g = table(id, 3, { rng: Rng.fromSeed(seed) });
      const ev = startHand(g);
      const shown = g.seats.map((s) => s.hole[2]! >> 2);
      if (ups.every((u, i) => shown[i] === parseCards(`${u}s`)[0]! >> 2)) return { g, ev };
    }
    throw new Error('no deal');
  };
  it('stud: the lowest card brings it in; razz: the highest', () => {
    const s = rig('stud', ['K', '4', '9']);
    expect(s.ev.find((e) => e.t === 'post' && e.kind === 'bring-in')).toMatchObject({ seat: 1, amount: 8 });
    expect(legal(s.g)).toMatchObject({ minTo: 20, maxTo: 20 });
    const r = rig('razz', ['K', '4', 'A']);
    expect(r.ev.find((e) => e.t === 'post' && e.kind === 'bring-in')).toMatchObject({ seat: 0 });
  });
  it('triple draw: all-in players still draw', () => {
    const g = table('td27', 2, { startingStack: 40 });
    startHand(g);
    while (g.phase === 'bet') act(g, legal(g).canRaise ? { type: 'raise' } : { type: 'call' });
    expect(g.phase).toBe('draw');
    let draws = 0;
    while (g.phase === 'draw') {
      act(g, { type: 'draw', discard: [0] });
      draws++;
    }
    expect(draws).toBe(6);
    expect(g.phase).toBe('done');
  });
});

describe('pots', () => {
  const s = (id: number, total: number, folded = false) => ({ id, total, folded });
  it('builds side pots and keeps folded chips in', () => {
    expect(sidePots([s(0, 50), s(1, 200), s(2, 200), s(3, 120, true)])).toEqual([
      { amount: 200, eligible: [0, 1, 2] }, { amount: 370, eligible: [1, 2] },
    ]);
  });
  it('always adds up', () => {
    fc.assert(fc.property(fc.array(fc.record({ total: fc.nat(500), folded: fc.boolean() }), { minLength: 2, maxLength: 6 }), (xs) => {
      const seats = xs.map((x, id) => ({ ...x, id }));
      fc.pre(seats.some((x) => !x.folded && x.total > 0));
      expect(sidePots(seats).reduce((a, p) => a + p.amount, 0)).toBe(seats.reduce((a, x) => a + x.total, 0));
    }));
  });
  const showdown = (variant: VariantId, holes: string[], board: string) => {
    const g = table(variant, holes.length);
    startHand(g);
    holes.forEach((h, i) => (g.seats[i]!.hole = parseCards(h)));
    g.deck = [];
    const rig = parseCards(board).reverse();
    g.deck.push(...rig);
    while (g.phase === 'bet') act(g, legal(g).canCheck ? { type: 'check' } : { type: 'call' });
    return g;
  };
  it('splits a tie evenly', () => {
    const g = showdown('nlhe', ['As2d', 'Ac3d'], 'KsKhQdQc9h');
    expect(g.seats.map((x) => x.stack)).toEqual([1000, 1000]);
  });
  it('hi-lo: best high and best low each take half, and one hand can scoop', () => {
    const g = showdown('plo8', ['KsKdQcJh', 'Ah2h9c9d'], '3c4d8sKhTc');
    expect(g.results[0]!.winners.map((w) => [w.seat, w.half])).toEqual([[0, 'high'], [1, 'low']]);
    const h = showdown('plo8', ['KsKdQcJh', 'AhAc9c9d'], 'TcJdQsKhTd');
    expect(h.results[0]!.winners.every((w) => w.half === 'all')).toBe(true);
  });
});

describe('tournament and cash', () => {
  it('raises the blinds on schedule', () => {
    const g = table('nlhe', 2, { mode: 'tournament', handsPerLevel: 2, startingStack: 100_000 });
    const bbs: number[] = [];
    for (let i = 0; i < 5; i++) {
      startHand(g);
      bbs.push(g.stakes.bb);
      act(g, { type: 'fold' });
    }
    expect(bbs).toEqual([20, 20, 30, 30, 50]);
    expect(levelAt(40).bb).toBeGreaterThan(levelAt(13).bb);
  });
  it('ranks two players knocked out together by their starting stacks', () => {
    for (let seed = 0; seed < 400; seed++) {
      const g = table('nlhe', 3, { mode: 'tournament', rng: Rng.fromSeed(seed) });
      g.seats[0]!.stack = 300;
      g.seats[1]!.stack = 500;
      startHand(g);
      while (g.phase === 'bet') {
        const L = legal(g);
        act(g, L.canRaise ? { type: 'raise', to: L.maxTo } : L.canCheck ? { type: 'check' } : { type: 'call' });
      }
      if (g.seats[0]!.out && g.seats[1]!.out) {
        expect([g.seats[0]!.place, g.seats[1]!.place]).toEqual([3, 2]);
        return;
      }
    }
    throw new Error('never happened');
  });
  it('tops up only in cash games and only between hands', () => {
    const g = table('nlhe', 2);
    g.seats[0]!.stack = 300;
    expect(reload(g, 0)).toBe(700);
    startHand(g);
    g.seats[0]!.stack = 1;
    expect(reload(g, 0)).toBe(0);
  });
});

describe('hidden information', () => {
  it('a view never contains another player’s hidden cards or the deck', () => {
    for (const v of VARIANT_LIST) {
      const g = table(v.id, 4);
      startHand(g);
      const w = viewFor(g, 1);
      expect(w.deck).toEqual([]);
      expect(w.rng).toEqual([0, 0, 0, 0]);
      for (const s of w.seats) if (s.id !== 1) s.hole.forEach((c, i) => expect(c === -1).toBe(!s.up[i]));
      expect(w.seats[1]!.hole).toEqual(g.seats[1]!.hole);
    }
  });
});
