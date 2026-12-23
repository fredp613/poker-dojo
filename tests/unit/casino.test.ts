import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import * as bac from '../../src/core/casino/baccarat';
import * as bj from '../../src/core/casino/blackjack';
import * as craps from '../../src/core/casino/craps';
import * as rl from '../../src/core/casino/roulette';
import { levelOf } from '../../src/core/casino/levels';
import { staked } from '../../src/core/casino/types';
import { Rng } from '../../src/core/rng';

const players = ['You', 'Dot', 'Gus'].map((name) => ({ name, avatar: name.toLowerCase() }));
const table = (seed: number) => ({ level: 1, min: 5, max: 500, bank: 1000, players, rng: Rng.fromSeed(seed) });
const card = (s: string) => '23456789TJQKA'.indexOf(s[0]!) * 4 + 'cdhs'.indexOf(s[1]!);

describe('roulette', () => {
  it('has the published edges', () => {
    expect(rl.edge('n17', 'european')).toBeCloseTo(1 / 37, 10);
    expect(rl.edge('red', 'european')).toBeCloseTo(1 / 37, 10);
    expect(rl.edge('red', 'french')).toBeCloseTo(0.5 / 37, 10);
    expect(rl.edge('d2', 'american')).toBeCloseTo(2 / 38, 10);
    expect(rl.edge(rl.inside(0, 1, 2, 3, 37), 'american')).toBeCloseTo(3 / 38, 10);
    expect(rl.edge('n17', 'triple')).toBeCloseTo(3 / 39, 10);
  });
  it('wheels hold every number once', () => {
    for (const [w, n] of [['european', 37], ['american', 38], ['triple', 39]] as const) expect(new Set(rl.WHEELS[w]).size).toBe(n);
  });
  it('accepts real spots and refuses made-up ones', () => {
    for (const s of ['n17', 'n17-20', 'n17-18', 'n16-17-18', 'n16-17-19-20', 'n16-17-18-19-20-21', 'n0-1', 'n0-2-3', 'red', 'c3']) expect(rl.legalSpot(s, 'european'), s).toBe(true);
    for (const s of ['n18-19', 'n17-23', 'n17-17', 'n20-17', 'n37', 'n0-37', 'n36-37', 'n3-4-5', 'pink', 'n0-1-2-3-37', 'n']) expect(rl.legalSpot(s, 'european'), s).toBe(false);
    expect(rl.legalSpot('n0-1-2-3-37', 'american')).toBe(true);
    for (const c of Object.values(rl.CALLS)) for (const [s] of c.chips) expect(rl.legalSpot(s, 'european'), s).toBe(true);
  });
  it('the racetrack calls cover the right part of the wheel', () => {
    const at = (k: string) => new Set(rl.CALLS[k]!.chips.flatMap(([s]) => rl.cover(s)));
    expect(at('voisins').size + at('tiers').size + at('orphelins').size).toBe(37);
    expect(rl.neighbours(0, 'european')).toEqual([3, 26, 0, 32, 15]);
  });
  it('pays and never loses a cent', () => {
    fc.assert(fc.property(fc.integer(), fc.array(fc.tuple(fc.constantFrom('red', 'd1', 'n17', 'n0', 'n17-20', 'c2', 'low'), fc.integer({ min: 1, max: 20 })), { maxLength: 8 }), (seed, bets) => {
      const g = rl.newRoulette({ ...table(seed), wheel: 'french' });
      for (const [s, x] of bets) rl.betRoulette(g, 0, s, x);
      const stake = staked(g.seats[0]!);
      const before = g.seats[0]!.bank + stake;
      const placed = { ...g.seats[0]!.bets };
      const n = rl.spin(g);
      const back = Object.entries(placed).reduce((a, [s, x]) => a + rl.returns(s, x, n, 'french'), 0);
      expect(g.seats[0]!.bank).toBeCloseTo(before - stake + back, 6);
      if (stake) expect(g.seats[0]!.net).toBeCloseTo(back - stake, 6);
    }));
  });
});

describe('craps', () => {
  const r: craps.CrapsRules = { odds: 345, field12: 3 };
  it('has the published edges', () => {
    const e = (s: string, x = r) => Math.round(craps.edge(s, x) * 10000) / 100;
    expect([e('pass'), e('dpass'), e('odds'), e('p6'), e('p5'), e('p4')]).toEqual([1.41, 1.36, 0, 1.52, 4, 6.67]);
    expect([e('field'), e('field', { ...r, field12: 2 }), e('h6'), e('h4'), e('any7'), e('craps'), e('yo')]).toEqual([2.78, 5.56, 9.09, 11.11, 16.67, 11.11, 11.11]);
  });
  it('plays out to those edges: every bet, followed to its end over all rolls', () => {
    // Expected result of a bet by recursion on the engine's own verdicts.
    const value = (spot: string, point: craps.Point | null): number => {
      let sum = 0;
      let stay = 0;
      for (let a = 1; a < 7; a++) for (let b = 1; b < 7; b++) {
        const t = a + b;
        const v = craps.judge(spot, 1, a, b, point, r);
        const next = point === null ? ((craps.POINTS as number[]).includes(t) ? (t as craps.Point) : null) : t === point || t === 7 ? null : point;
        if (v && 'back' in v) sum += v.back - 1;
        else if (v) sum += value(v.to, point ?? 6);
        else if (next !== point && /pass/.test(spot)) sum += value(spot, next);
        else stay++;
      }
      return sum / (36 - stay);
    };
    expect(-value('pass', null)).toBeCloseTo(craps.edge('pass', r), 8);
    expect(-value('dpass', null)).toBeCloseTo(craps.edge('dpass', r), 8);
    for (const p of craps.POINTS) {
      expect(value('odds', p)).toBeCloseTo(0, 8);
      expect(value('lay', p)).toBeCloseTo(0, 8);
    }
    for (const s of ['field', 'any7', 'craps', 'yo', 'h4', 'h8']) expect(-value(s, 6), s).toBeCloseTo(craps.edge(s, r), 8);
  });
  it('opens and closes bets at the right times', () => {
    const g = craps.newCraps({ ...table(1), rules: r });
    expect(craps.betCraps(g, 0, 'come', 10)).toBe(false);
    expect(craps.betCraps(g, 0, 'pass', 10)).toBe(true);
    expect(craps.betCraps(g, 0, 'odds', 10)).toBe(false);
    g.point = 6;
    expect(craps.betCraps(g, 0, 'pass', 10)).toBe(false);
    expect(craps.betCraps(g, 0, 'odds', 50)).toBe(true);
    expect(craps.betCraps(g, 0, 'odds', 1)).toBe(false);
    expect(craps.locked(g, 'pass')).toBe(true);
  });
  it('place bets that win stay up and rest on the come-out', () => {
    expect(craps.judge('p6', 12, 3, 4, null, r)).toBeNull();
    expect(craps.judge('p6', 12, 2, 4, 8, r)).toEqual({ back: 26 });
    expect(craps.judge('h6', 5, 3, 3, 8, r)).toEqual({ back: 50 });
    expect(craps.judge('h6', 5, 2, 4, 8, r)).toEqual({ back: 0 });
  });
  it('keeps the books straight over long sessions, and passes the dice only on a seven-out', () => {
    fc.assert(fc.property(fc.integer(), (seed) => {
      const g = craps.newCraps({ ...table(seed), rules: r });
      const pick = Rng.fromSeed(seed ^ 5);
      for (let i = 0; i < 40; i++) {
        g.phase = 'bet';
        const spots = Object.keys(craps.SPOTS);
        for (let k = 0; k < 3; k++) craps.betCraps(g, 0, spots[pick.int(spots.length)]!, 5 + pick.int(10));
        const s = g.seats[0]!;
        const total = s.bank + staked(s);
        const { point, shooter } = g;
        const x = craps.roll(g);
        expect(s.bank + staked(s)).toBeCloseTo(total + s.net, 5);
        expect(g.shooter !== shooter).toBe(point !== null && x.total === 7);
      }
    }), { numRuns: 60 });
  });
});

describe('baccarat', () => {
  const r: bac.BacRules = { decks: 8, banker: 'five', tie: 8, pairs: true };
  it('counts every 8-deck deal to the published odds', () => {
    const o = bac.odds(8);
    expect(o.player + o.banker + o.tie).toBeCloseTo(1, 10);
    expect([o.banker, o.player, o.tie].map((x) => Math.round(x * 1e4) / 100)).toEqual([45.86, 44.62, 9.52]);
    expect((['banker', 'player', 'tie', 'ppair'] as const).map((s) => Math.round(bac.edge(s, r) * 1e4) / 100)).toEqual([1.06, 1.24, 14.36, 10.36]);
    expect(bac.edge('banker', { ...r, banker: 'six' })).toBeCloseTo(0.0146, 3);
  });
  it('follows the third-card rules', () => {
    expect([3, 4, 5, 6].map((b) => [0, 1, 2, 3, 4, 5, 6, 7, 8, 9].filter((t) => bac.bankerDraws(b, t)).join(''))).toEqual(['012345679', '234567', '4567', '67']);
    expect([bac.bankerDraws(5, null), bac.bankerDraws(6, null), bac.bankerDraws(7, 6), bac.bankerDraws(2, 8)]).toEqual([true, false, false, true]);
  });
  it('deals legal hands and settles them', () => {
    fc.assert(fc.property(fc.integer(), (seed) => {
      const g = bac.newBaccarat({ ...table(seed), rules: r });
      for (let i = 0; i < 90; i++) {
        g.phase = 'bet';
        bac.betBaccarat(g, 0, 'banker', 5);
        const before = g.seats[0]!.bank;
        bac.deal(g);
        const p = bac.total(g.player);
        const b = bac.total(g.banker);
        expect(g.winner).toBe(p === b ? 'tie' : p > b ? 'player' : 'banker');
        expect(g.seats[0]!.bank - before).toBeCloseTo(g.winner === 'banker' ? 9.75 : g.winner === 'tie' ? 5 : 0, 6);
      }
    }), { numRuns: 25 });
  });
});

describe('blackjack', () => {
  const r: bj.BjRules = { decks: 6, h17: false, das: true, natural: 1.5, surrender: false, deep: 0.75 };
  const spot = (hand: string, up: string, rules = r) => {
    const g = bj.newBlackjack({ ...table(1), rules });
    g.seats[0]!.bets = { main: 10 };
    const cs = hand.split(' ').map(card);
    Object.assign(g, { phase: 'play', dealer: [card(up), card('5c')], hands: [[{ cards: cs, bet: 10, doubled: false, split: false, over: false, gave: false, back: 0 }], [], []], seen: [...cs, card(up), card('5c')], turn: { seat: 0, hand: 0 } });
    return bj.lines(g);
  };
  it('knows basic strategy', () => {
    const want: [string, string, bj.BjMove][] = [
      ['Tc 6d', 'Th', 'hit'], ['Tc 6d', '6h', 'stand'], ['Tc 2d', '2h', 'hit'], ['Tc 2d', '4h', 'stand'], ['Tc 3d', '2h', 'stand'], ['6c 5d', 'Th', 'double'], ['6c 4d', 'Th', 'hit'], ['5c 4d', '3h', 'double'], ['5c 4d', '2h', 'hit'],
      ['Ac 7d', '9h', 'hit'], ['Ac 7d', '7h', 'stand'], ['Ac 7d', '4h', 'double'], ['Ac 6d', '6h', 'double'], ['Ac 8d', '6h', 'stand'], ['8c 8d', 'Th', 'split'], ['Ac Ad', 'Th', 'split'], ['Tc Td', '6h', 'stand'], ['9c 9d', '7h', 'stand'], ['9c 9d', '9h', 'split'], ['5c 5d', '6h', 'double'], ['4c 4d', '5h', 'split'],
    ];
    for (const [h, up, m] of want) expect(spot(h, up)[0]!.move, `${h} against ${up}`).toBe(m);
    expect(spot('Tc 6d', 'Th', { ...r, surrender: true })[0]!.move).toBe('surrender');
  });
  it('values 16 against a ten, and the whole game, close to published figures', () => {
    const l = Object.fromEntries(spot('Tc 6d', 'Th').map((x) => [x.move, x.ev]));
    expect(l.stand).toBeCloseTo(-0.54, 1);
    expect(l.hit).toBeCloseTo(-0.535, 1);
    expect(bj.houseEdge(r)).toBeGreaterThan(0.003);
    expect(bj.houseEdge(r)).toBeLessThan(0.0065);
    expect(bj.houseEdge({ ...r, h17: true }) - bj.houseEdge(r)).toBeCloseTo(0.0021, 3);
    expect(bj.houseEdge({ ...r, natural: 1.2 }) - bj.houseEdge(r)).toBeCloseTo(0.0136, 3);
  });
  it('plays full rounds without losing track of money or cards', () => {
    fc.assert(fc.property(fc.integer(), (seed) => {
      const g = bj.newBlackjack({ ...table(seed), rules: { ...r, surrender: true } });
      const pick = Rng.fromSeed(seed ^ 9);
      for (let n = 0; n < 12; n++) {
        g.phase = 'bet';
        const start = g.seats.map((s) => s.bank);
        for (const s of g.seats) bj.betBlackjack(g, s.id, 'main', 10);
        bj.dealBlackjack(g);
        if (g.phase === ('insure' as string)) {
          bj.insure(g, 0, pick.next() < 0.5);
          bj.afterPeek(g);
        }
        while (g.phase === ('play' as string)) {
          const m = bj.moves(g);
          expect(bj.move(g, m[pick.int(m.length)]!)).toBe(true);
        }
        while (bj.dealerStep(g) !== null);
        expect(g.phase).toBe('done');
        g.seats.forEach((s, i) => expect(s.bank).toBeCloseTo(start[i]! + s.net, 6));
        expect(g.seen.length + g.shoe.length).toBe(312);
        const d = bj.count(g.dealer);
        if (g.hands.flat().some((h) => !h.gave && bj.count(h.cards).total <= 21 && !bj.isNatural(h))) expect(d.total).toBeGreaterThanOrEqual(17);
      }
    }), { numRuns: 80 });
  });
  it('never uses the hole card for advice', () => {
    const g = bj.newBlackjack({ ...table(3), rules: r });
    bj.betBlackjack(g, 0, 'main', 10);
    do {
      g.phase = 'bet';
      g.seats[0]!.bets = { main: 10 };
      bj.dealBlackjack(g);
    } while (g.phase !== ('play' as string));
    const a = bj.lines(g);
    const swap = structuredClone(g);
    const other = swap.shoe.findIndex((c) => bj.value(c) !== bj.value(g.dealer[1]!));
    const hole = swap.dealer[1]!;
    swap.seen[swap.seen.lastIndexOf(hole)] = swap.shoe[other]!;
    swap.dealer[1] = swap.shoe[other]!;
    swap.shoe[other] = hole;
    expect(bj.lines(swap)).toEqual(a);
  });
});

describe('around the table', async () => {
  const { newHouse, bet, open, edgeOf } = await import('../../src/core/casino/play');
  const { HOUSE_GAMES } = await import('../../src/core/casino/types');
  const { advise, markBets, markPlay } = await import('../../src/core/casino/advice');
  const { ask } = await import('../../src/core/casino/questions');
  const { placeFor, playFor, SPECIALS, insuresFor } = await import('../../src/core/casino/regulars');
  const { LEVELS } = await import('../../src/core/casino/levels');
  const { HOUSE_COACHES } = await import('../../src/core/casino/coaches');
  const { OPPONENTS } = await import('../../src/app/opponents');
  const { rateHouse } = await import('../../src/core/rating');
  const { FLAT } = await import('../../src/core/mind');
  const cast = (ids: string[]) => ['you', ...ids].map((id) => ({ name: id, avatar: id }));

  it('every game has five levels, four coaches and a speciality for each regular', () => {
    for (const k of HOUSE_GAMES) {
      expect(LEVELS[k].map((l) => l.rating)).toEqual([800, 1100, 1400, 1700, 2000]);
      expect(HOUSE_COACHES.filter((c) => c.game === k).map((c) => c.rank)).toEqual([1, 2, 3, 4]);
      for (const o of OPPONENTS) expect(SPECIALS[k][o.id], `${k} ${o.id}`).toBeDefined();
    }
  });
  it('questions always have one right answer among different options', () => {
    const rng = Rng.fromSeed(12);
    for (const k of HOUSE_GAMES) for (let level = 1; level <= 5; level++) {
      const g = newHouse(k, level, 1000, cast([]), Rng.fromSeed(level));
      for (let i = 0; i < 300; i++) {
        const q = ask(g, rng);
        expect(new Set(q.options).size, q.prompt).toBe(q.options.length);
        expect(q.options.length, q.prompt).toBeGreaterThanOrEqual(2);
        expect(q.options[q.answer], q.prompt).toBeDefined();
        expect(`${q.prompt}${q.options}${q.why}`).not.toMatch(/NaN|undefined|Infinity/);
      }
    }
  });
  it('regulars play legally all night, and nobody’s money goes missing', () => {
    for (const k of HOUSE_GAMES) for (let n = 0; n < 6; n++) {
      const rng = Rng.fromSeed(n + 50);
      const ids = rng.shuffle(OPPONENTS.map((o) => o.id)).slice(0, 4);
      const g = newHouse(k, 1 + (n % 5), 1500, cast(ids), Rng.fromSeed(n));
      for (let r = 0; r < 60; r++) {
        open(g);
        const start = g.seats.map((s) => s.bank + staked(s));
        for (const s of g.seats.slice(1)) placeFor(g, s.id, { enter: 0, push: 0.05, noise: 0.03 }, rng);
        const a = advise(g);
        expect(a, k).not.toBeNull();
        expect(a!.label).not.toMatch(/NaN|undefined/);
        if (a!.move.t === 'bet') for (const [spot, x] of a!.move.bets) expect(bet(g, 0, spot, x), `${k} ${spot} ${x} bank ${g.seats[0]!.bank}`).toBe(true);
        g.seats.forEach((s, i) => expect(s.bank + staked(s)).toBeCloseTo(start[i]!, 5));
        if (g.game === 'roulette') rl.spin(g);
        else if (g.game === 'craps') craps.roll(g);
        else if (g.game === 'baccarat') bac.deal(g);
        else {
          bj.dealBlackjack(g);
          if (g.phase === ('insure' as string)) {
            expect(advise(g)!.move.t).toBe('insure');
            for (const s of g.seats.slice(1)) bj.insure(g, s.id, insuresFor(g, s.id));
            bj.afterPeek(g);
          }
          while (g.phase === ('play' as string)) {
            if (g.turn.seat === 0) {
              const x = advise(g)!;
              expect(markPlay(g, (x.move as { m: bj.BjMove }).m).grade).toBe('best');
              bj.move(g, (x.move as { m: bj.BjMove }).m);
            } else expect(bj.move(g, playFor(g, g.turn.seat, FLAT, rng))).toBe(true);
          }
          while (bj.dealerStep(g) !== null);
        }
        g.seats.forEach((s, i) => expect(s.bank + staked(s), `${k} ${s.avatar} round ${r}`).toBeCloseTo(start[i]! + s.net, 4));
        if (g.seats[0]!.bank < g.min) g.seats[0]!.bank += 1500;
      }
    }
  });
  it('marks bets by what they cost', () => {
    const c = newHouse('craps', 3, 1000, cast([]), Rng.fromSeed(1));
    expect(markBets(c, { pass: 10 })!.grade).toBe('best');
    expect(markBets(c, { any7: 10 })!.grade).toBe('blunder');
    expect(markBets(c, { pass: 10, h6: 5 })!.grade).toMatch(/inaccuracy|good/);
    expect(markBets(c, {})).toBeNull();
    const w = newHouse('roulette', 4, 1000, cast([]), Rng.fromSeed(1));
    expect(markBets(w, { n17: 10 })!.grade).toBe('best');
    expect(markBets(w, { 'n0-1-2-3-37': 10 })!.grade).toMatch(/inaccuracy|mistake/);
    expect(markBets(w, { red: 600 })!.grade).toBe('mistake');
    expect(edgeOf(newHouse('baccarat', 3, 1000, cast([]), Rng.fromSeed(1)), 'banker')).toBeGreaterThan(edgeOf(newHouse('baccarat', 3, 1000, cast([]), Rng.fromSeed(1)), 'player'));
  });
  it('ratings rise with good decisions and fall with poor ones, whatever the luck', () => {
    expect(rateHouse(1000, 20, 1100, 95, 30).delta).toBeGreaterThan(10);
    expect(rateHouse(1000, 20, 1100, 50, 30).delta).toBeLessThan(0);
    expect(rateHouse(1000, 20, 1100, 95, 30, 1).delta).toBeLessThan(rateHouse(1000, 20, 1100, 95, 30).delta);
    expect(rateHouse(1000, 20, 1100, 95, 0).delta).toBe(0);
  });
});

describe('fair deals', () => {
  it('naturals, sevens and pockets turn up as often as they should', () => {
    const rng = Rng.fromSeed(99);
    let naturals = 0;
    let sevens = 0;
    const pockets = new Set<number>();
    const N = 12_000;
    for (let i = 0; i < N; i++) {
      const t = () => table(rng.int(1e9));
      const b = bj.newBlackjack({ ...t(), rules: levelOf('blackjack', 2).rules as bj.BjRules });
      bj.betBlackjack(b, 0, 'main', 10);
      bj.dealBlackjack(b);
      if (bj.isNatural(b.hands[0]![0]!)) naturals++;
      const c = craps.newCraps({ ...t(), rules: levelOf('craps', 1).rules as craps.CrapsRules });
      if (craps.roll(c).total === 7) sevens++;
      pockets.add(rl.spin(rl.newRoulette({ ...t(), wheel: 'european' })));
    }
    expect(naturals / N).toBeGreaterThan(0.0415);
    expect(naturals / N).toBeLessThan(0.0535);
    expect(sevens / N).toBeCloseTo(1 / 6, 1);
    expect(pockets.size).toBe(37);
  });
});
