import { describe, expect, it } from 'vitest';
import { closeGame, closeHand, createLive, DEFAULT_LIVE, type LiveSetup, money, readLive, readSave, resultText } from '../../src/app/session';
import { analyse, odds } from '../../src/core/ai/analysis';
import { parseCards } from '../../src/core/cards';
import { addSeat, type GameState, legal, setHole, startHand, viewFor } from '../../src/core/engine';
import { beginReplay, passTo, replayTo, type Step, step, undoStep } from '../../src/core/replay';
import { Rng } from '../../src/core/rng';

const c = parseCards;
const start = (o: Partial<LiveSetup> = {}, stacks = [200, 200, 200, 200]) =>
  createLive({ ...DEFAULT_LIVE, ...o, players: stacks.map((stack, i) => ({ name: ['', 'Dana', 'Sam', 'Lee', 'Ana'][i]!, stack })) }, 'fred');
const total = (g: GameState) => g.seats.reduce((a, s) => a + s.stack + (g.phase === 'done' || g.phase === 'over' ? 0 : s.total), 0);
const run = (g: GameState, steps: Step[]) => steps.forEach((s) => step(g, s));
const F: Step = { type: 'fold' }, X: Step = { type: 'check' }, C: Step = { type: 'call' };

describe('a real table', () => {
  it('takes names, chips, cents and the button from the setup', () => {
    const { g } = start({ sb: 0.25, bb: 0.5, button: 2 }, [40, 20.5, 60, 60]);
    expect(g.seats.map((s) => [s.name, s.stack])).toEqual([['fred', 4000], ['Dana', 2050], ['Sam', 6000], ['Lee', 6000]]);
    startHand(g);
    expect(g.button).toBe(2);
    expect(g.seats[3]!.bet).toBe(25);
    expect(g.seats[0]!.bet).toBe(50);
    expect(g.toAct).toBe(1);
    expect(money(g, 50)).toBe('$0.50');
    expect(money(g, 4000)).toBe('$40');
    expect(g.seats.every((s) => s.hole.every((x) => x === -1))).toBe(true);
  });

  it('waits for each board card and never invents one', () => {
    const { g } = start();
    startHand(g); // you deal: Dana and Sam post, Lee is first
    setHole(g, 0, c('AsKs'));
    run(g, [F, { type: 'raise', to: 600 }, F, C]);
    expect(g.phase).toBe('cards');
    expect(() => step(g, X)).toThrow();
    expect(() => step(g, { type: 'board', cards: c('As7d2c') })).toThrow(/already out/);
    expect(() => step(g, { type: 'board', cards: c('7d2c') })).toThrow(/Pick 3/);
    run(g, [{ type: 'board', cards: c('Ah7d2c') }, X, { type: 'raise', to: 800 }, C, { type: 'board', cards: c('9h') }, X, X, { type: 'board', cards: c('3s') }, X, X]);
    expect(g.phase).toBe('show');
    expect(total(g)).toBe(80_000);
    expect(() => step(g, { type: 'settle', shown: {}, mucked: [] })).toThrow(/Sam’s cards/);
    step(g, { type: 'settle', shown: { 2: c('AdQd') }, mucked: [] });
    expect(g.phase).toBe('done');
    expect(g.seats[0]!.stack).toBe(20_000 + 600 + 800 + 100);
    expect(resultText(g)).toMatch(/^You win \$29 with pair of aces/i);
    expect(total(g)).toBe(80_000);
  });

  it('settles from a muck, or from who won, with side pots', () => {
    const a = start({}, [200, 50, 200]).g;
    startHand(a);
    run(a, [{ type: 'raise', to: 20_000 }, C, C]);
    for (const b of ['Ah7d2c', '9h', '3s']) step(a, { type: 'board', cards: c(b) });
    expect(a.phase).toBe('show');
    const b = structuredClone(a);
    expect(() => step(a, { type: 'settle', shown: {}, mucked: [], won: [{ hi: [1], lo: [] }, null] })).toThrow();
    expect(() => step(a, { type: 'settle', shown: {}, mucked: [], won: [{ hi: [1], lo: [] }, { hi: [1], lo: [] }] })).toThrow(/who won/);
    step(a, { type: 'settle', shown: {}, mucked: [], won: [{ hi: [1], lo: [] }, { hi: [0, 2], lo: [] }] });
    expect(a.seats.map((s) => s.stack)).toEqual([15_000, 15_000, 15_000]);
    expect(resultText(a)).not.toMatch(/with/);
    step(b, { type: 'settle', shown: {}, mucked: [1, 2] });
    expect(b.seats.map((s) => s.stack)).toEqual([45_000, 0, 0]);
  });

  it('splits high and low when told who took each half', () => {
    const { g } = start({ variant: 'plo8' }, [100, 100]);
    startHand(g);
    run(g, [C, X]);
    for (const b of ['Ah7d2c', '9h', '3s']) run(g, [{ type: 'board', cards: c(b) }, X, X]);
    step(g, { type: 'settle', shown: {}, mucked: [], won: [{ hi: [0], lo: [1] }] });
    expect(g.seats.map((s) => s.stack)).toEqual([10_000, 10_000]);
  });

  it('takes back any step, and keeps what is not part of the hand', () => {
    const { g: g0 } = start();
    const r = beginReplay(g0);
    startHand(g0);
    r.hole = c('AsKs');
    setHole(g0, 0, r.hole);
    const seen: string[] = [];
    const steps: Step[] = [F, C, C, X, { type: 'board', cards: c('Ah7d2c') }, X, X, { type: 'raise', to: 500 }];
    for (const s of steps) {
      seen.push(JSON.stringify(g0));
      step(g0, s);
      r.acts.push(s);
    }
    g0.nextStakes = { sb: 200, bb: 400, ante: 0 };
    g0.seats[1]!.name = 'Dee';
    let g = g0;
    while (r.acts.length) g = undoStep(r, g);
    expect(g.nextStakes).toEqual({ sb: 200, bb: 400, ante: 0 });
    expect(g.seats[1]!.name).toBe('Dee');
    const { nextStakes: _, ...rest } = g;
    rest.seats[1]!.name = 'Dana';
    expect(JSON.parse(JSON.stringify(rest))).toEqual(JSON.parse(seen[0]!));
  });

  it('lets you jump to a later player, but never past yourself', () => {
    const { g } = start({ button: 0 }, [200, 200, 200, 200, 200]);
    startHand(g); // Dana sb, Sam bb, Lee first, then Ana, you, Dana
    expect(passTo(g, 3)).toEqual([]);
    expect(passTo(g, 4)).toEqual([F]);
    expect(passTo(g, 1)).toBeNull();
    run(g, [F, C, F, C]);
    expect(passTo(g, 4)).toBeNull();
    step(g, X);
    step(g, { type: 'board', cards: c('Ah7d2c') });
    expect(passTo(g, 4)).toEqual([X, X]);
  });

  it('changes blinds, players and the button between hands', () => {
    const { g } = start({ button: 3 });
    startHand(g);
    g.nextStakes = { sb: 200, bb: 500, ante: 50 };
    expect(g.stakes.bb).toBe(200);
    run(g, [F, F, F]);
    expect(g.phase).toBe('done');
    addSeat(g, 1, { name: 'New', avatar: 'gus', stack: 5000 });
    expect(g.seats.map((s) => s.name)).toEqual(['fred', 'Dana', 'New', 'Sam', 'Lee']);
    expect(g.button).toBe(4);
    startHand(g);
    expect(g.button).toBe(0);
    expect(g.stakes).toEqual({ sb: 200, bb: 500, ante: 50 });
    expect(g.seats[2]!.total).toBe(550);
    run(g, [F, F, F, F]);
    g.nextButton = 1;
    startHand(g);
    expect(g.button).toBe(1);
  });

  it('coaches from your cards alone, in amounts people really bet', () => {
    const { g } = start();
    startHand(g);
    setHole(g, 0, c('AsAd'));
    run(g, [{ type: 'raise', to: 600 }]);
    const v = viewFor(g, 0);
    const a = analyse(v, 0, Rng.fromSeed(1), 0.6);
    expect(a.lines[a.best]!.action.type).toBe('raise');
    for (const l of a.lines) if (l.action.type === 'raise') expect(l.action.to! % 100).toBe(0);
    expect(odds(v, 0, Rng.fromSeed(1), true).equity).toBeGreaterThan(0.5);
  });

  it('replays, rates and stores a game like any other', () => {
    const s = start();
    s.replay = beginReplay(s.g);
    startHand(s.g);
    s.replay.hole = c('AsKs');
    setHole(s.g, 0, s.replay.hole);
    const steps: Step[] = [F, C, F, X];
    for (const x of ['Ah7d2c', '9h', '3s']) steps.push({ type: 'board', cards: c(x) }, X, { type: 'raise', to: 1000 }, C);
    steps[2] = C;
    steps.splice(3, 0, F);
    steps.length = 0;
    // Lee folds, you raise, Dana folds, Sam calls, then you bet every street.
    steps.push(F, { type: 'raise', to: 600 }, F, C);
    for (const x of ['Ah7d2c', '9h', '3s']) steps.push({ type: 'board', cards: c(x) }, X, { type: 'raise', to: 1000 }, C);
    steps.push({ type: 'settle', shown: {}, mucked: [2] });
    for (const x of steps) {
      step(s.g, x);
      s.replay.acts.push(x);
    }
    expect(replayTo(s.replay, 99).g).toEqual(s.g);
    expect(replayTo(s.replay, 1).g.seats[0]!.hole).toEqual(c('AsKs'));
    expect(readLive(JSON.parse(JSON.stringify(s)))).toEqual(JSON.parse(JSON.stringify(s)));
    const row = closeHand(s, [], 200);
    expect(row.netBb).toBe((600 + 3000 + 100) / 200);
    expect(row.detail.hole).toBe('As Ks');
    const p = { cashRating: 1000, cashGames: 3, tournamentRating: 1000, tournamentGames: 0, peakRating: 1000 } as Parameters<typeof closeGame>[1];
    const e = closeGame(s, p);
    expect(e.delta).toBeGreaterThan(0);
    expect(e.profile.cashGames).toBe(4);
    const quiet = closeGame({ ...s, unranked: true }, p);
    expect(quiet.delta).toBe(0);
    expect(quiet.profile.cashGames).toBe(3);
  });

  it('keeps chips whole through random tables', () => {
    const rng = Rng.fromSeed(7);
    for (let k = 0; k < 250; k++) {
      const n = 2 + rng.int(8);
      const s = createLive({ ...DEFAULT_LIVE, variant: (['nlhe', 'plo', 'plo8', 'short', 'lhe', 'plo5'] as const)[k % 6]!, mode: k % 2 ? 'cash' : 'tournament', ante: k % 3 ? 0 : 1, button: rng.int(n), players: Array.from({ length: n }, () => ({ name: '', stack: 5 + rng.int(200) })) }, 'f');
      const g = s.g;
      const over = () => g.phase === 'over';
      for (let hand = 0; hand < 4 && !over() && g.seats.filter((x) => !x.out && x.stack > 0).length > 1; hand++) {
        const sum = g.seats.reduce((a, x) => a + x.stack, 0);
        startHand(g);
        const deck = rng.shuffle(Array.from({ length: 36 }, (_, i) => i + 16));
        for (let i = 0; i < 200 && g.phase !== 'done' && !over(); i++) {
          if (g.phase === 'cards') step(g, { type: 'board', cards: deck.splice(0, g.street === 1 ? 3 : 1) });
          else if (g.phase === 'show') step(g, { type: 'settle', mucked: [], shown: Object.fromEntries(g.seats.filter((x) => !x.folded && !x.out).map((x) => [x.id, deck.splice(0, x.hole.length)])) });
          else {
            const L = legal(g);
            const x = rng.next();
            step(g, L.canRaise && x < 0.25 ? { type: 'raise', to: L.minTo + rng.int(L.maxTo - L.minTo + 1) } : L.canCheck ? X : x < 0.6 ? C : F);
          }
        }
        expect(['done', 'over']).toContain(g.phase);
        expect(g.seats.reduce((a, x) => a + x.stack, 0)).toBe(sum);
      }
    }
  });
});

describe('games kept side by side', () => {
  it('a real table is not mistaken for a practice game', () => {
    const s = start();
    expect(readLive(null)).toBeNull();
    expect(readLive({ v: 1, g: { v: 1 } })).toBeNull();
    expect(readSave(s)).not.toBeNull();
  });
});
