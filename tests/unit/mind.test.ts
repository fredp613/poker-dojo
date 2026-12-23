import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { OPPONENTS } from '../../src/app/opponents';
import { decide } from '../../src/core/ai/bot';
import { act, newGame, startHand, viewFor } from '../../src/core/engine';
import { afterHand, baseline, feel, FLAT, grit, grow, METERS, type Mind, MOODS, newCharacter, newMind, type Outcome, outcome, PERSONAS, readCharacter, remark, standing, tableTalk, toneOf } from '../../src/core/mind';
import { Rng } from '../../src/core/rng';
import { chatty, type Cue, line } from '../../src/core/talk';

const calm = PERSONAS.find((p) => p.id === 'steady')!;
const hot = PERSONAS.find((p) => p.id === 'hothead')!;
const flat: Outcome = { swing: 0, played: false, won: false, badBeat: false, pushedOut: false, potBb: 0 };
const even = (): Mind => ({ meters: { spirits: 55, composure: 60, confidence: 55, energy: 80, focus: 60, patience: 60 }, mood: 'calm', cold: 0, quirk: 0.3 });

describe('feelings', () => {
  it('stay in range, stay JSON, and keep play nudges small, whatever happens', () => {
    fc.assert(fc.property(fc.integer(), fc.array(fc.record({ swing: fc.double({ min: -1, max: 1, noNaN: true }), badBeat: fc.boolean(), pushedOut: fc.boolean(), played: fc.boolean() }), { maxLength: 60 }), fc.constantFrom(...OPPONENTS), (seed, hands, o) => {
      const rng = Rng.fromSeed(seed);
      const c = newCharacter(o.id, o.traits);
      const m = newMind(c, rng);
      for (const h of hands) afterHand(m, c, { ...flat, ...h, won: h.swing > 0 }, rng);
      for (const k of METERS) expect(m.meters[k]).toSatisfy((x: number) => x >= 0 && x <= 100);
      expect(MOODS).toContain(m.mood);
      expect(JSON.parse(JSON.stringify(m))).toEqual(m);
      const t = toneOf(m);
      expect(Math.abs(t.enter)).toBeLessThanOrEqual(0.08);
      expect(Math.abs(t.push)).toBeLessThanOrEqual(0.08);
      expect(t.noise).toBeLessThanOrEqual(0.05);
    }));
  });
  it('hurt more to lose than please to win, and most after a bad beat', () => {
    const c = newCharacter('x', { o: 0, c: 0, e: 0, a: 0, n: 0 });
    const after = (o: Partial<Outcome>) => {
      const m = even();
      afterHand(m, c, { ...flat, played: true, ...o }, Rng.fromSeed(4));
      return m.meters.composure;
    };
    const base = after({});
    expect(base - after({ swing: -0.6 })).toBeGreaterThan(2 * (after({ swing: 0.6, won: true }) - base));
    expect(after({ swing: -0.6, badBeat: true })).toBeLessThan(after({ swing: -0.6 }) - 8);
  });
  it('hit a hothead harder than a steady hand, and a legend softer than a rookie', () => {
    const drop = (traits: typeof calm.traits, xp = 0) => {
      const m = even();
      feel(m, { ...newCharacter('x', traits), xp }, { composure: -20 });
      return 60 - m.meters.composure;
    };
    expect(drop(hot.traits)).toBeGreaterThan(drop(calm.traits) * 1.8);
    expect(drop(hot.traits, 3000)).toBeLessThan(drop(hot.traits) * 0.6);
  });
  it('drift home again, and long nights wear people out', () => {
    const c = newCharacter('x', calm.traits);
    const m = even();
    m.meters.composure = 5;
    const rng = Rng.fromSeed(9);
    for (let i = 0; i < 40; i++) afterHand(m, c, flat, rng);
    expect(Math.abs(m.meters.composure - baseline(c).composure)).toBeLessThan(15);
    expect(m.meters.energy).toBeLessThan(65);
  });
  it('tilt means more hands and more raising; doubt means the opposite', () => {
    const m = even();
    m.meters.composure = 5;
    expect(toneOf(m)).toSatisfy((t: typeof FLAT) => t.enter < -0.04 && t.push > 0.05);
    m.meters.composure = 60;
    m.meters.confidence = 5;
    expect(toneOf(m)).toSatisfy((t: typeof FLAT) => t.enter > 0.02 && t.push < -0.02);
  });
  it('a cool front unsettles the table and a rattled one encourages it', () => {
    const run = (conf: number, comp: number) => {
      const bot = { m: even(), ch: newCharacter('b', { o: 0, c: 0, e: 0, a: 0, n: 0 }) };
      const you = even();
      you.meters.confidence = conf;
      you.meters.composure = comp;
      tableTalk([bot], { m: you, ch: newCharacter('you', calm.traits) });
      return bot.m.meters.confidence;
    };
    expect(run(95, 95)).toBeLessThan(55);
    expect(run(10, 10)).toBeGreaterThan(55);
  });
  it('needling lands from strength and backfires from weakness', () => {
    const to = (nerve: number) => {
      const you = even();
      you.meters.confidence = nerve;
      const m = even();
      return [remark(m, newCharacter('x', calm.traits), 'needle', you), m.meters.composure] as const;
    };
    expect(to(95)[0]).toBe(true);
    expect(to(95)[1]).toBeLessThan(60);
    expect(to(5)[0]).toBe(false);
  });
});

describe('what a hand meant', () => {
  it('spots a bad beat only for the player who was ahead', () => {
    const g = newGame({ variant: 'nlhe', mode: 'cash', stakes: { sb: 5, bb: 10, ante: 0 }, startingStack: 1000, rng: Rng.fromSeed(1), players: [0, 1].map((i) => ({ name: `${i}`, avatar: '', bot: null })) });
    const card = (s: string) => '23456789TJQKA'.indexOf(s[0]!) * 4 + 'cdhs'.indexOf(s[1]!);
    g.board = ['As', 'Kd', '7c', '2h', '9d'].map(card);
    Object.assign(g.seats[0]!, { hole: ['Ah', 'Kh'].map(card), folded: false, total: 1000, startStack: 1000 });
    Object.assign(g.seats[1]!, { hole: ['9s', '9h'].map(card), folded: false, total: 1000, startStack: 1000 });
    g.results = [{ amount: 2000, winners: [{ seat: 1, amount: 2000 }] }] as never;
    expect(outcome(g, 0)).toMatchObject({ badBeat: true, won: false });
    expect(outcome(g, 0).swing).toBeLessThan(-0.9);
    expect(outcome(g, 1)).toMatchObject({ badBeat: false, won: true, potBb: 200 });
  });
});

describe('growth', () => {
  it('rewards playing, playing well and winning, and ranks go up in order', () => {
    const c = newCharacter('you', calm.traits);
    const lost = grow(c, { hands: 30, result: 0, won: false, accuracy: 40 });
    const good = grow(c, { hands: 30, result: 0, won: false, accuracy: 90 });
    const won = grow(c, { hands: 30, result: 1, won: true, accuracy: 90 });
    expect(lost.xp).toBeGreaterThan(0);
    expect(good.xp).toBeGreaterThan(lost.xp);
    expect(won).toMatchObject({ games: 1, wins: 1 });
    expect(won.xp).toBeGreaterThan(good.xp);
    expect([0, 120, 400, 1000, 2400].map((x) => standing(x).rank)).toEqual([1, 2, 3, 4, 5]);
    expect(standing(5000)).toMatchObject({ next: null, share: 1 });
    expect(grit(2400)).toBeGreaterThan(0.9);
  });
  it('refuses damaged records', () => {
    const c = newCharacter('you', calm.traits);
    expect(readCharacter(JSON.parse(JSON.stringify(c)))).toEqual(c);
    for (const bad of [null, {}, { ...c, xp: 'lots' }, { ...c, xp: -1 }, { ...c, traits: { ...c.traits, n: 7 } }, { ...c, id: 'x'.repeat(50) }]) expect(readCharacter(bad)).toBeNull();
  });
});

describe('play', () => {
  it('a flat mood changes nothing, at any level', () => {
    for (const level of [1, 3, 4]) {
      const g = newGame({ variant: 'nlhe', mode: 'cash', stakes: { sb: 5, bb: 10, ante: 0 }, startingStack: 1000, rng: Rng.fromSeed(5), players: [0, 1].map((i) => ({ name: `${i}`, avatar: '', bot: { level, style: 'steady' } })) });
      startHand(g);
      expect(decide(viewFor(g, g.toAct), Rng.fromSeed(8), structuredClone(FLAT))).toEqual(decide(viewFor(g, g.toAct), Rng.fromSeed(8)));
    }
  });
  it('furious bots put more money in than worried ones', () => {
    const into = (tone: typeof FLAT) => {
      let n = 0;
      for (let i = 0; i < 150; i++) {
        const g = newGame({ variant: 'nlhe', mode: 'cash', stakes: { sb: 5, bb: 10, ante: 0 }, startingStack: 1000, rng: Rng.fromSeed(i), players: [0, 1, 2].map((k) => ({ name: `${k}`, avatar: '', bot: { level: 2, style: 'steady' } })) });
        startHand(g);
        const rng = Rng.fromSeed(i + 999);
        while (g.phase === 'bet') act(g, decide(viewFor(g, g.toAct), rng, tone));
        n += g.log.filter((e) => e.type === 'raise' || e.type === 'call').length;
      }
      return n;
    };
    expect(into({ enter: -0.08, push: 0.08, noise: 0 })).toBeGreaterThan(into({ enter: 0.05, push: -0.05, noise: 0 }) * 1.15);
  });
});

describe('table talk', () => {
  it('always has a line, avoids repeats, and loud people talk more', () => {
    const cues: Cue[] = ['win', 'bigwin', 'lose', 'badbeat', 'raise', 'allin', 'fold', 'idle', 'needled', 'brushed', 'praised', 'stared', 'heroLost', 'heroWon'];
    const rng = Rng.fromSeed(3);
    for (const mood of MOODS) for (const cue of cues) {
      const a = line(cue, mood, rng);
      expect(a.length).toBeGreaterThan(3);
      expect(line(cue, mood, rng, [a])).not.toBe(a);
      expect(chatty(hot.traits, mood, cue)).toBeGreaterThan(chatty({ ...hot.traits, e: -0.8 }, mood, cue));
    }
  });
});
