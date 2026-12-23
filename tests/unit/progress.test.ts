import { newCharacter } from '../../src/core/mind';
import Sqlite from 'better-sqlite3';
import { drizzle as onDisk } from 'drizzle-orm/better-sqlite3';
import { drizzle as inWasm } from 'drizzle-orm/sql-js';
import initSqlJs from 'sql.js';
import { describe, expect, it } from 'vitest';
import { closeGame, closeHand, createGame, DEFAULT_SETUP, readSave, resultText } from '../../src/app/session';
import { leaks, ratingLine, summarise } from '../../src/app/stats';
import { reviewGame, worstGrade } from '../../src/app/review';
import { withDefaults } from '../../src/app/settings';
import { act, legal, newGame, startHand } from '../../src/core/engine';
import { beginReplay, replayTo } from '../../src/core/replay';
import { VARIANT_LIST } from '../../src/core/variants';
import { decide } from '../../src/core/ai/bot';
import { viewFor } from '../../src/core/engine';
import { expectedScore, gameScore, rateCash, rateTournament } from '../../src/core/rating';
import { Rng } from '../../src/core/rng';
import type { Hand, Profile, User } from '../../src/db/schema';
import { KEEP_REPLAYS, migrate, Store } from '../../src/db/store';

describe('rating', () => {
  const foes = (place: number, n = 6, rating = 1000) => Array.from({ length: n }, (_, i) => ({ rating, place: i + 1 })).filter((f) => f.place !== place);
  it('is even money between equals', () => expect(expectedScore(1500, 1500)).toBe(0.5));
  it('rewards higher finishes, and beating stronger players more', () => {
    const d = [1, 2, 3, 4, 5, 6].map((p) => rateTournament(1000, 20, p, foes(p)).delta);
    expect(d).toEqual([...d].sort((a, b) => b - a));
    expect(d[0]).toBe(-d[5]!);
    expect(rateTournament(1000, 20, 1, foes(1, 6, 1700)).delta).toBeGreaterThan(d[0]!);
  });
  it('help shrinks gains but never softens losses', () => {
    expect(rateTournament(1000, 20, 1, foes(1), 1).delta).toBeLessThan(rateTournament(1000, 20, 1, foes(1), 0).delta);
    expect(rateTournament(1000, 20, 6, foes(6), 1).delta).toBe(rateTournament(1000, 20, 6, foes(6), 0).delta);
  });
  it('cash: a few lucky hands barely count, and the rating never leaves its floor', () => {
    expect(rateCash(1000, 20, 100, 2, [1000]).delta).toBeLessThan(rateCash(1000, 20, 100, 60, [1000]).delta);
    expect(rateCash(1000, 20, 100, 0, [1000]).delta).toBe(0);
    expect(rateCash(100, 0, -5000, 200, [100]).after).toBe(100);
  });
  it('game score stays within 0 to 100', () => {
    expect(gameScore(100, 1)).toBe(100);
    expect(gameScore(0, -3)).toBe(0);
  });
});

const profile: Profile = { userId: 'u', tournamentRating: 1040, tournamentGames: 3, cashRating: 1000, cashGames: 0, peakRating: 1040, coachId: 'mabel', settings: {} };

describe('finishing games', () => {
  const play = (mode: 'tournament' | 'cash', heroWins: boolean) => {
    const s = createGame({ ...DEFAULT_SETUP, mode, players: 2 }, 'Fred', Rng.fromSeed(1));
    let guard = 0;
    while (s.g.phase !== 'over' && guard++ < 400 && !(mode === 'cash' && guard > 12)) {
      startHand(s.g);
      while (s.g.phase === 'bet') {
        const hero = s.g.toAct === s.g.hero;
        const L = legal(s.g);
        act(s.g, hero === heroWins ? (L.canRaise ? { type: 'raise', to: L.minTo } : L.canCheck ? { type: 'check' } : { type: 'call' }) : L.canCheck ? { type: 'check' } : { type: 'fold' });
      }
      closeHand(s, [{ street: 'Preflop', board: '', did: 'Fold', best: 'Fold', grade: 'best', lossBb: 0, accuracy: 100, equity: 0.4 }], s.g.stakes.bb);
    }
    return s;
  };
  it('a tournament win raises the rating and can unlock a coach', () => {
    const e = closeGame(play('tournament', true), profile);
    expect(e.session.place).toBe(1);
    expect(e.delta).toBeGreaterThan(0);
    expect(e.unlocked.map((c) => c.id)).toContain('teo');
    expect(e.profile.peakRating).toBe(e.session.ratingAfter);
    expect(e.session.score).toBe(100);
  });
  it('a loss lowers the rating but keeps the peak', () => {
    const e = closeGame(play('tournament', false), profile);
    expect(e.session.place).toBe(2);
    expect(e.delta).toBeLessThan(0);
    expect(e.profile.peakRating).toBe(1040);
  });
  it('cash results are measured in big blinds against everything bought', () => {
    const s = play('cash', true);
    const e = closeGame(s, profile);
    expect(e.session.netBb).toBeCloseTo((s.g.seats[0]!.stack - 1000) / 10, 1);
    expect(e.profile.cashGames).toBe(1);
  });
  it('describes who won', () => {
    expect(resultText(play('cash', true).g)).toMatch(/^You win \$/);
  });
  it('refuses broken or finished saves', () => {
    const s = createGame(DEFAULT_SETUP, 'Fred');
    expect(readSave(JSON.parse(JSON.stringify(s)))).not.toBeNull();
    for (const bad of [null, {}, { v: 2 }, { ...s, g: { ...s.g, variant: 'snap' } }, { ...s, g: { ...s.g, phase: 'over' } }]) expect(readSave(bad)).toBeNull();
  });
});

const hand = (i: number, o: Partial<Hand> = {}): Hand => ({
  id: `h${i}`, userId: 'u', sessionId: 's', variant: 'nlhe', mode: 'cash', playedAt: i, netBb: -1, vpip: true, pfr: false, bets: 0, calls: 2, showdown: true, won: false, accuracy: 60, evLossBb: 1,
  detail: { no: i, hole: 'As Kd', board: '', result: '', decisions: [{ street: 'River', board: '', did: 'Call 20', best: 'Fold', grade: 'mistake', lossBb: 1, accuracy: 60, equity: 0.2 }] }, ...o,
});

describe('game review', () => {
  it('replays every game exactly, from any step', () => {
    for (const v of VARIANT_LIST) {
      const rng = Rng.fromSeed(77);
      const g = newGame({ variant: v.id, mode: 'tournament', handsPerLevel: 2, rng, players: [1, 2, 3, 1].map((level, i) => ({ name: `${i}`, avatar: '', bot: { level, style: 'loose' } })) });
      for (let n = 0; n < 4 && g.phase !== 'over'; n++) {
        const r = beginReplay(g);
        startHand(g);
        const states = [structuredClone(g)];
        while (g.phase === 'bet' || g.phase === 'draw') {
          const a = decide(viewFor(g, g.toAct), rng);
          r.acts.push(a);
          act(g, a);
          states.push(structuredClone(g));
        }
        const stored = JSON.parse(JSON.stringify(r));
        expect(JSON.stringify(stored).length).toBeLessThan(5000);
        states.forEach((s, i) => expect(replayTo(stored, i).g).toEqual(s));
      }
    }
  });
  it('finds the costly decisions and names the habit behind them', () => {
    const d = (did: string, best: string, grade: string, lossBb: number, street = 'River') => ({ street, board: '', did, best, grade, lossBb, accuracy: 50, equity: 0.3 });
    const h = (no: number, decisions: ReturnType<typeof d>[], sessionId = 's') => hand(no, { sessionId, detail: { no, hole: 'As Kd', board: '', result: '', decisions } });
    const r = reviewGame([h(2, [d('Call 40', 'Fold', 'blunder', 6), d('Check', 'Check', 'best', 0, 'Flop')]), h(1, [d('Call 20', 'Fold', 'mistake', 2), d('Check', 'Bet 20 (50% pot)', 'inaccuracy', 1)]), h(3, [d('Fold', 'Call 9', 'blunder', 99)], 'other')], 's');
    expect(r.hands.map((x) => x.detail.no)).toEqual([1, 2]);
    expect(r.moments.map((m) => m.d.lossBb)).toEqual([6, 2, 1]);
    expect(r.takeaways[0]).toMatchObject({ title: 'You called when folding was better', times: 2, cost: 8 });
    expect(r.takeaways[1]!.title).toBe('You checked when betting was better');
    expect(r.grades).toMatchObject({ best: 1, blunder: 1, mistake: 1, inaccuracy: 1 });
    expect(worstGrade(r.hands[1]!)).toBe('blunder');
  });
  it('moves everyone to the new views once, then respects their choice', () => {
    expect(withDefaults({})).toMatchObject({ view: 'high', design: 'dojo' });
    expect(withDefaults({ view: '2d', sound: false })).toMatchObject({ view: 'high', sound: false });
    expect(withDefaults({ view: '3d', revision: 2 }).view).toBe('high');
    expect(withDefaults({ view: 'table', revision: 3 }).view).toBe('table');
  });
  it('writes hand names into sentences without breaking card letters', () => {
    const s = createGame({ ...DEFAULT_SETUP, variant: 'razz', players: 2 }, 'Fred', Rng.fromSeed(4));
    startHand(s.g);
    while (s.g.phase === 'bet') act(s.g, legal(s.g).canCheck ? { type: 'check' } : { type: 'call' });
    expect(resultText(s.g)).toMatch(/with ([A-Z0-9](-[A-Z0-9])+ low|pair)/);
  });
});

describe('statistics', () => {
  it('adds up', () => {
    const s = summarise([hand(1), hand(2, { vpip: false, won: true, netBb: 5, bets: 2 })]);
    expect(s).toMatchObject({ hands: 2, vpip: 0.5, wonAtShowdown: 0.5, winRate: 200, aggression: 0.5 });
    expect(s.grades.mistake).toBe(2);
    expect(summarise([]).accuracy).toBe(0);
  });
  it('names leaks only with enough hands', () => {
    expect(leaks(Array.from({ length: 29 }, (_, i) => hand(i)))).toEqual([]);
    const t = leaks(Array.from({ length: 40 }, (_, i) => hand(i))).map((l) => l.title);
    expect(t).toContain('You play a lot of hands');
    expect(t).toContain('You call more than you bet');
  });
  it('draws ratings oldest first', () => {
    const x = (endedAt: number, ratingAfter: number) => ({ endedAt, ratingAfter, mode: 'cash' }) as never;
    expect(ratingLine([x(3, 30), x(1, 10)], 'cash').map((p) => p.rating)).toEqual([10, 30]);
  });
});

describe('storage, on both SQLite engines', async () => {
  const SQL = await initSqlJs();
  const engines = {
    'sql.js (browser)': () => {
      const raw = new SQL.Database();
      raw.exec('PRAGMA foreign_keys = ON');
      const up = () => migrate({ exec: (q) => raw.exec(q), version: () => Number(raw.exec('PRAGMA user_version')[0]!.values[0]![0]) });
      up();
      up(); // running twice is harmless
      return new Store(inWasm(raw));
    },
    'better-sqlite3 (server)': () => {
      const raw = new Sqlite(':memory:');
      raw.pragma('foreign_keys = ON');
      migrate({ exec: (q) => raw.exec(q), version: () => raw.pragma('user_version', { simple: true }) as number });
      return new Store(onDisk(raw));
    },
  };
  it('upgrades a database made by the first version without losing anything', async () => {
    const { MIGRATIONS } = await import('../../src/db/migrations');
    const raw = new SQL.Database();
    raw.exec(MIGRATIONS[0]!.sql);
    raw.exec("PRAGMA user_version = 1; INSERT INTO users VALUES ('u', 'fred@example.com', 'player', 'h', 's', 'i', 5); INSERT INTO invites (id, note, created_at, expires_at) VALUES ('i', 'x', 1, 2); INSERT INTO profiles VALUES ('u', 1111, 2, 1000, 0, 1111, 'teo', '{}');");
    const file = raw.export();
    const again = new SQL.Database(file);
    migrate({ exec: (q) => again.exec(q), version: () => Number(again.exec('PRAGMA user_version')[0]!.values[0]![0]) });
    const s = new Store(inWasm(again));
    expect(s.userByName('Fred@example.com')).toMatchObject({ role: 'player', passwordHash: 'h', adminKey: null });
    expect(s.profile('u').tournamentRating).toBe(1111);
    expect(s.invite('i')?.role).toBe('player');
    s.makeAdmin('u', 'i', 9);
    s.setAdminKey('u', { sealed: { salt: 'a', iv: 'b', data: 'c' }, chain: ['d'] });
    expect(s.userById('u')).toMatchObject({ role: 'admin', adminInviteId: 'i', adminKey: { chain: ['d'] } });
  });
  const user: User = { id: 'u', username: 'Fred', role: 'player', passwordHash: 'h', passwordSalt: 's', inviteId: 'i', adminInviteId: null, adminKey: null, createdAt: 5 };
  for (const [name, open] of Object.entries(engines)) {
    it(name, () => {
      const s = open();
      s.addInvite({ id: 'i', note: 'x', role: 'player', createdBy: 'boss', createdAt: 1, expiresAt: 9 });
      expect(s.invites('boss')).toHaveLength(1);
      expect(s.invites('u')).toHaveLength(0);
      s.addUser(user, { id: 'k', userId: 'u', publicKey: 'p', alg: -7, counter: 0, transports: ['internal'], createdAt: 5 });
      expect(s.userByName(' fred ')?.id).toBe('u');
      expect(s.invite('i')).toMatchObject({ redeemedAt: 5, redeemedBy: 'Fred' });
      expect(s.inviteUsed('i')).toBe(true);
      expect(() => s.addUser({ ...user, id: 'v' })).toThrow();
      expect(s.userById('v')).toBeUndefined();
      s.touchPasskey('k', 4);
      expect(s.passkeysFor('u')[0]).toMatchObject({ counter: 4, transports: ['internal'] });
      s.saveProfile('u', { cashRating: 1200, settings: { view: '3d' } });
      expect(s.profile('u')).toMatchObject({ cashRating: 1200, settings: { view: '3d' } });
      s.addHand(hand(1));
      s.addHand(hand(1));
      s.addHand(hand(2));
      expect(s.hands('u').map((x) => x.id)).toEqual(['h2', 'h1']);
      for (let i = 10; i < 10 + KEEP_REPLAYS; i++) s.addHand(hand(i, { detail: { ...hand(i).detail, replay: { start: {} as never, acts: [] } } }));
      s.addHand(hand(5000));
      s.addHand(hand(5001));
      const kept = s.hands('u').filter((x) => x.detail.replay);
      expect(kept).toHaveLength(KEEP_REPLAYS - 2);
      expect(s.hands('u').find((x) => x.id === 'h10')!.detail).toMatchObject({ no: 10, decisions: [{ grade: 'mistake' }] });
      s.putSave('u', { a: 1 }, 1);
      s.putSave('u', { a: 2 }, 2);
      expect(s.save('u')).toEqual({ a: 2 });
      const you = newCharacter('you', { o: 0, c: 0, e: 0, a: 0, n: 0 });
      s.saveCharacters('u', [you, { ...you, id: 'dot' }], 1);
      s.saveCharacters('u', [{ ...you, xp: 12.5 }], 2);
      expect(s.characters('u').map((c) => [c.id, c.xp]).sort()).toEqual([['dot', 0], ['you', 12.5]]);
      const row = { userId: 'u', game: 'craps' as const, rating: 1000, games: 0, peak: 1000, coachId: null, save: { v: 1 }, updatedAt: 1 };
      s.saveHouseGame(row);
      s.saveHouseGame({ ...row, rating: 1040, peak: 1040, save: null, updatedAt: 2 });
      s.saveHouseGame({ ...row, game: 'roulette' });
      expect(s.houseGames('u').map((x) => [x.game, x.rating, x.save]).sort()).toEqual([['craps', 1040, null], ['roulette', 1000, { v: 1 }]]);
      s.resetProgress('u');
      expect(s.houseGames('u')).toEqual([]);
      expect(s.characters('u')).toEqual([]);
      expect([s.hands('u').length, s.save('u'), s.profile('u').cashRating]).toEqual([0, null, 1000]);
      expect(s.userByName('Fred')).toBeDefined();
    });
  }
});
