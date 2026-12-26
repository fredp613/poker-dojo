import { describe, expect, it } from 'vitest';
import { parseCards } from '../../src/core/cards';
import * as f from '../../src/core/family/five';
import * as p from '../../src/core/family/patience';
import * as s from '../../src/core/family/shed';
import { chooseBid, thinkFive, worlds } from '../../src/core/family/think500';
import * as w from '../../src/core/family/war';
import { Rng } from '../../src/core/rng';

const c = parseCards;
const who = (n: number) => Array.from({ length: n }, (_, i) => ({ name: `P${i}`, avatar: 'gus' }));

describe('500', () => {
  it('has the right decks and Avondale values', () => {
    expect(f.fiveDeck(false)).toHaveLength(43);
    expect(f.fiveDeck(true)).toHaveLength(46);
    expect(new Set(f.fiveDeck(true)).size).toBe(46);
    const v = (n: number, suit: number) => f.value({ t: 'tricks', n, suit });
    expect([v(6, 3), v(6, 0), v(6, 1), v(6, 2), v(6, f.NT)]).toEqual([40, 60, 80, 100, 120]);
    expect([v(8, 3), v(10, 2), v(10, f.NT)]).toEqual([240, 500, 520]);
    expect(f.value({ t: 'misere', open: false })).toBe(250);
  });
  it('ranks joker, right bower, left bower, then ace', () => {
    const [jh, jd, ah, jc] = c('JhJdAhJc') as [number, number, number, number];
    const order = [52, jh, jd, ah].map((x) => f.power(x, 2, 2));
    expect(order).toEqual([...order].sort((a, b) => b - a));
    expect(f.suitIn(jd, 2)).toBe(2);
    expect(f.suitIn(jc, 2)).toBe(0);
    expect(f.power(53, 2, 2)).toBeGreaterThan(f.power(52, 2, 2));
    // The left bower must follow trumps, not its own suit.
    expect(f.legalFive([jd, ...c('5d9c')], { leader: 1, plays: [{ seat: 1, card: c('Ad')[0]! }] }, 2)).toEqual(c('5d'));
    // With no trumps a joker is only for when you cannot follow.
    expect(f.legalFive([52, ...c('5d9c')], { leader: 1, plays: [{ seat: 1, card: c('Ad')[0]! }] }, f.NT)).toEqual(c('5d'));
  });
  const hand = (g: f.FiveState, bid: f.Bid, won: number) => {
    f.dealFive(g);
    g.turn = 0;
    g.high = { seat: 0, bid };
    g.phase = 'trick';
    g.seats[0]!.won = won;
    g.seats[1]!.won = bid.t === 'misere' ? 10 - won : 10 - won;
    for (const x of g.seats) x.hand = [];
    f.nextTrick(g);
  };
  it('scores bids, slams, misères and the end of the game', () => {
    const g = f.newFive({ players: who(4), quebec: false, target: 500 });
    hand(g, { t: 'tricks', n: 7, suit: 2 }, 8);
    expect(g.gained).toEqual([200, 20]);
    hand(g, { t: 'tricks', n: 7, suit: 2 }, 6);
    expect(g.gained).toEqual([-200, 40]);
    hand(g, { t: 'tricks', n: 6, suit: 3 }, 10);
    expect(g.gained).toEqual([250, 0]);
    hand(g, { t: 'misere', open: false }, 0);
    expect(g.gained).toEqual([250, 0]);
    expect(g.scores).toEqual([500, 60]);
    expect(g.winner).toBe(0);
    expect(g.phase).toBe('over');
  });
  it('only a made bid wins the game', () => {
    const g = f.newFive({ players: who(4), quebec: false, target: 500 });
    g.scores = [100, 490];
    hand(g, { t: 'tricks', n: 6, suit: 2 }, 7);
    expect(g.scores[1]).toBe(520);
    expect(g.phase).toBe('scored');
  });
  it('plays whole games by the rules, with either deck', () => {
    const rng = Rng.fromSeed(5);
    let made = 0;
    let bids = 0;
    for (let k = 0; k < 6; k++) {
      const g = f.newFive({ players: who(4), quebec: k % 2 === 1, target: 500, rng });
      for (let i = 0; i < 4000 && g.phase !== 'over'; i++) {
        if (g.phase === 'deal' || g.phase === 'scored') {
          if (g.high) {
            bids++;
            made += g.gained[(g.high.seat % 2) as 0] > 0 ? 1 : 0;
          }
          f.dealFive(g);
        } else if (g.phase === 'trick') f.nextTrick(g);
        else {
          const a = thinkFive(g, g.turn, 2, rng).move;
          if (a.t === 'bid') f.bidFive(g, a.bid);
          else if (a.t === 'bury') f.buryFive(g, a.cards);
          else f.playFive(g, a.card, a.suit);
        }
      }
      expect(g.phase).toBe('over');
    }
    expect(bids).toBeGreaterThan(10);
    expect(made / bids).toBeGreaterThan(0.45);
  }, 60_000);
  it('thinks only with what a player can see', () => {
    const g = f.newFive({ players: who(4), quebec: false, target: 500, rng: Rng.fromSeed(3) });
    f.dealFive(g);
    const t = structuredClone(g);
    [t.seats[1]!.hand, t.seats[3]!.hand] = [t.seats[3]!.hand, t.seats[1]!.hand];
    expect(chooseBid(t, 0, 3, Rng.fromSeed(9)).bid).toEqual(chooseBid(g, 0, 3, Rng.fromSeed(9)).bid);
    for (const x of worlds(g, 0, 20, Rng.fromSeed(1))) {
      expect(x.map((h) => h.length)).toEqual([10, 10, 10, 10]);
      expect(new Set(x.flat()).size).toBe(40);
      expect(x[0]).toEqual(g.seats[0]!.hand);
    }
  });
  it('better players win more', () => {
    const rng = Rng.fromSeed(21);
    let diff = 0;
    for (let k = 0; k < 60; k++) {
      const g = f.newFive({ players: who(4), quebec: false, target: 500, rng });
      do {
        f.dealFive(g);
        while (g.phase === 'bid') f.bidFive(g, (thinkFive(g, g.turn, g.turn % 2 ? 1 : 3, rng).move as { bid: f.Bid | null }).bid);
      } while (!g.high);
      while (g.phase !== 'scored' && g.phase !== 'over') {
        if (g.phase === 'trick') f.nextTrick(g);
        else {
          const a = thinkFive(g, g.turn, g.turn % 2 ? 1 : 3, rng).move;
          if (a.t === 'bury') f.buryFive(g, a.cards);
          else if (a.t === 'play') f.playFive(g, a.card, a.suit);
        }
      }
      diff += g.gained[0] - g.gained[1];
    }
    expect(diff).toBeGreaterThan(0);
  }, 90_000);
  it('follows a real game, asking only for what it cannot know', () => {
    const g = f.newFive({ players: who(4), quebec: false, target: 500, manual: true, dealer: 3 });
    const mine = c('JhJdAhKhQhAsKsAd5c6c');
    f.dealFive(g, mine);
    expect(g.turn).toBe(0);
    f.bidFive(g, { t: 'tricks', n: 7, suit: 2 });
    for (let i = 0; i < 3; i++) f.bidFive(g, null);
    expect(g.phase).toBe('kitty');
    f.takeKitty(g, [52, ...c('9c4d')]);
    f.buryFive(g, c('5c6c9c'));
    f.playFive(g, 52);
    expect(() => f.playFive(g, c('Ah')[0]!)).toThrow(/already out/);
    for (const x of c('5h6h7h')) f.playFive(g, x);
    expect(g.phase).toBe('trick');
    expect(g.turn).toBe(0);
    f.nextTrick(g);
    expect(thinkFive(g, 0, 4, Rng.fromSeed(1)).move.t).toBe('play');
  });
});

describe('Crazy Eights and Last Card', () => {
  it('has a full deck of its own', () => {
    expect(s.shedDeck('last')).toHaveLength(108);
    expect(new Set(s.shedDeck('last')).size).toBe(108);
    expect(s.shedDeck('eights').reduce((a, x) => a + s.worth('eights', x), 0)).toBe(4 * (50 + 1 + 40 + 2 + 3 + 4 + 5 + 6 + 7 + 9));
  });
  const set = (o: Partial<s.ShedState>, hands: number[][], n = hands.length, game: 'eights' | 'last' = 'eights') => {
    const g = s.newShed({ game, players: who(n), target: 0, actions: !!o.actions, starter: 0 });
    s.startShed(g);
    hands.forEach((h, i) => (g.seats[i]!.hand = h));
    return Object.assign(g, { turn: 0, dir: 1 }, o);
  };
  it('matches suit or rank, and eights go on anything', () => {
    const [k] = c('Kh');
    const g = set({ pile: [k!], suit: 2 }, [c('Kc5h8s2d'), c('9d9c')]);
    expect(s.playable(g)).toEqual(c('Kc5h8s'));
    expect(() => s.playShed(g, c('8s')[0]!)).toThrow(/suit/);
    s.playShed(g, c('8s')[0]!, 1);
    expect(g.suit).toBe(1);
    expect(s.playable(g)).toEqual(c('9d'));
  });
  it('skips, turns round and hands out cards', () => {
    const red = (r: number, copy = 0) => r * 4 + copy * 100;
    const g = set({ pile: [red(5)], suit: 0 }, [[red(s.DRAW2), red(1), red(2)], [red(3), red(4)], [red(s.REVERSE), red(6)], [red(7), red(8)]], 4, 'last');
    s.playShed(g, red(s.DRAW2));
    expect(g.seats[1]!.hand).toHaveLength(4);
    expect(g.turn).toBe(2);
    s.playShed(g, red(s.REVERSE));
    expect(g.turn).toBe(1);
    const h = set({ pile: [red(5)], suit: 0 }, [[53, red(1)], [red(3)]], 2, 'last');
    expect(s.playable(h)).toEqual([red(1)]);
  });
  it('finishes games at every level without losing a card', () => {
    const rng = Rng.fromSeed(11);
    for (let k = 0; k < 60; k++) {
      const game = k % 2 ? 'last' : 'eights';
      const g = s.newShed({ game, players: who(2 + (k % 5)), target: k % 3 ? 100 : 0, actions: k % 4 === 0, rng });
      for (let i = 0; i < 6000 && g.phase !== 'over'; i++) {
        if (g.phase === 'round') {
          s.startShed(g);
          continue;
        }
        const m = s.thinkShed(g, 1 + (k % 3), rng).move;
        if (m.t === 'play') s.playShed(g, m.card, m.suit);
        else if (m.t === 'draw') s.drawShed(g);
        else s.passShed(g);
        const all = [...g.stock, ...g.pile, ...g.seats.flatMap((x) => x.hand)];
        expect(new Set(all).size).toBe(s.shedDeck(game).length);
      }
      expect(g.phase).toBe('over');
    }
  });
  it('follows a real game', () => {
    const g = s.newShed({ game: 'eights', players: who(3), target: 100, actions: true, manual: true, starter: 1 });
    s.startShed(g, c('2h3h4h5h6h'), c('Kd')[0]!);
    expect(g.turn).toBe(1);
    s.playShed(g, c('Kh')[0]!);
    s.playShed(g, c('Qh')[0]!);
    expect(g.turn).toBe(1); // you were skipped
    s.playShed(g, c('9h')[0]!);
    s.playShed(g, c('9s')[0]!);
    expect(g.turn).toBe(0);
    expect(() => s.drawShed(g)).toThrow();
    s.drawShed(g, c('2s')[0]!);
    s.playShed(g, c('2s')[0]!);
    expect(g.seats[1]!.hand).toHaveLength(5);
    s.playShed(g, c('2d')[0]!);
    expect(g.phase).toBe('owe');
    s.receive(g, c('AcAd'));
    expect(g.seats[0]!.hand).toHaveLength(7);
  });
});

describe('War', () => {
  it('always ends, and keeps all the cards', () => {
    const rng = Rng.fromSeed(2);
    for (let k = 0; k < 40; k++) {
      const g = w.newWar({ players: who(2 + (k % 3)), limit: k % 2 ? 26 : 0, rng });
      const all = g.seats.reduce((a, x) => a + x.deck.length, 0);
      let i = 0;
      for (; i < 60_000 && g.phase !== 'over'; i++) {
        w.stepWar(g);
        expect(g.seats.reduce((a, x) => a + x.deck.length, 0) + g.down.flat().length).toBe(all);
      }
      expect(g.phase).toBe('over');
      if (k % 2) expect(g.battles).toBeLessThanOrEqual(26);
    }
  });
  it('fights ties with three down and one up', () => {
    const g = w.newWar({ players: who(2), limit: 0, manual: true });
    expect(() => w.stepWar(g)).toThrow();
    w.stepWar(g, { 0: c('9h')[0]!, 1: c('9c')[0]! });
    expect(g.phase).toBe('war');
    w.stepWar(g, { 0: c('Ah')[0]!, 1: c('2c')[0]! });
    expect(g.down[0]!.map((x) => x.up)).toEqual([true, false, false, false, true]);
    w.stepWar(g);
    expect(g.seats.map((x) => x.deck.length)).toEqual([31, 21]);
  });
});

describe('Solitaire', () => {
  it('knows which cards go where', () => {
    const g = p.newPatience({ draw: 1, rng: Rng.fromSeed(1) });
    expect(g.cols.map((x) => x.down.length)).toEqual([0, 1, 2, 3, 4, 5, 6]);
    expect(g.stock).toHaveLength(24);
    g.cols[0] = { down: [], up: c('9h') };
    g.cols[1] = { down: c('2c'), up: c('8s7h') };
    g.cols[2] = { down: [], up: [] };
    g.cols[3] = { down: [], up: c('KdQs') };
    expect(p.allowed(g, { t: 'move', from: 'c1', n: 2, to: 'c0' })).toBe(true);
    expect(p.allowed(g, { t: 'move', from: 'c1', n: 1, to: 'c0' })).toBe(false);
    expect(p.allowed(g, { t: 'move', from: 'c3', n: 2, to: 'c2' })).toBe(true);
    expect(p.allowed(g, { t: 'move', from: 'c3', n: 1, to: 'c2' })).toBe(false);
    p.movePatience(g, { t: 'move', from: 'c1', n: 2, to: 'c0' });
    expect(g.cols[1]!.up).toEqual(c('2c'));
  });
  it('wins some games by its own hints, never loses a card, and knows when to stop', () => {
    let won = 0;
    for (let k = 0; k < 200; k++) {
      const g = p.newPatience({ draw: 1, rng: Rng.fromSeed(k) });
      let i = 0;
      for (; i < 3000 && g.phase === 'play'; i++) {
        const h = p.hintPatience(g);
        if (!h) break;
        p.movePatience(g, h.move);
        if (i % 50 === 0) expect(new Set(p.seenPatience(g)).size).toBe(52);
      }
      expect(i).toBeLessThan(3000);
      won += g.phase === 'won' ? 1 : 0;
    }
    expect(won, `won ${won}`).toBeGreaterThan(30);
  });
  it('follows a real layout, asking for each card as it is turned', () => {
    const g = p.newPatience({ draw: 3, manual: true, up: c('KhQs2d5c9h8sAd') });
    p.movePatience(g, { t: 'move', from: 'c1', n: 1, to: 'c0' });
    expect(g.phase).toBe('need');
    p.nameCards(g, c('3c'));
    p.movePatience(g, { t: 'draw' });
    expect(p.needed(g)).toBe(3);
    p.nameCards(g, c('4c4d4h'));
    expect(g.waste.at(-1)).toBe(c('4h')[0]);
    p.movePatience(g, { t: 'move', from: 'c6', n: 1, to: 'f1' });
    expect(p.needed(g)).toBe(1);
    expect(p.seenPatience(g)).toHaveLength(11);
  });
});
