import { and, desc, eq, sql } from 'drizzle-orm';
import type { BaseSQLiteDatabase } from 'drizzle-orm/sqlite-core';
import { START_RATING } from '../core/rating';
import { MIGRATIONS } from './migrations';
import * as t from './schema';

// The driver result type differs between sql.js and better-sqlite3 and is never read.
type Db = BaseSQLiteDatabase<'sync', any, any>;

export const KEEP_REPLAYS = 400;

export interface RawSql {
  exec(sql: string): unknown;
  version(): number;
}

export function migrate(raw: RawSql) {
  for (let i = raw.version(); i < MIGRATIONS.length; i++) {
    raw.exec('BEGIN');
    try {
      raw.exec(MIGRATIONS[i]!.sql);
      raw.exec(`PRAGMA user_version = ${i + 1}`);
      raw.exec('COMMIT');
    } catch (e) {
      raw.exec('ROLLBACK');
      throw e;
    }
  }
}

/** Every query in the app lives here, and runs unchanged in the browser and on the server. */
export class Store {
  constructor(private db: Db) {}

  userByName(name: string) {
    return this.db.select().from(t.users).where(eq(sql`lower(${t.users.username})`, name.trim().toLowerCase())).get() as t.User | undefined;
  }
  userById(id: string) {
    return this.db.select().from(t.users).where(eq(t.users.id, id)).get() as t.User | undefined;
  }
  addUser(u: t.User, key?: t.Passkey) {
    this.db.transaction((tx) => {
      tx.insert(t.users).values(u).run();
      if (key) tx.insert(t.passkeys).values(key).run();
      tx.insert(t.profiles).values({ userId: u.id, tournamentRating: START_RATING, cashRating: START_RATING, peakRating: START_RATING, coachId: 'mabel', settings: {} }).run();
      if (u.inviteId) tx.update(t.invites).set({ redeemedAt: u.createdAt, redeemedBy: u.username }).where(eq(t.invites.id, u.inviteId)).run();
    });
  }
  passkeysFor(userId: string) {
    return this.db.select().from(t.passkeys).where(eq(t.passkeys.userId, userId)).all() as t.Passkey[];
  }
  touchPasskey(id: string, counter: number) {
    this.db.update(t.passkeys).set({ counter }).where(eq(t.passkeys.id, id)).run();
  }

  invites() {
    return this.db.select().from(t.invites).orderBy(desc(t.invites.createdAt)).all() as t.Invite[];
  }
  invite(id: string) {
    return this.db.select().from(t.invites).where(eq(t.invites.id, id)).get() as t.Invite | undefined;
  }
  addInvite(i: Pick<t.Invite, 'id' | 'note' | 'createdAt' | 'expiresAt'>) {
    this.db.insert(t.invites).values(i).onConflictDoNothing().run();
  }
  revokeInvite(id: string, at: number) {
    this.db.update(t.invites).set({ revokedAt: at }).where(eq(t.invites.id, id)).run();
  }
  inviteUsed(id: string) {
    return !!this.db.select({ id: t.users.id }).from(t.users).where(eq(t.users.inviteId, id)).get();
  }

  profile(userId: string) {
    return this.db.select().from(t.profiles).where(eq(t.profiles.userId, userId)).get() as t.Profile;
  }
  saveProfile(userId: string, p: Partial<Omit<t.Profile, 'userId'>>) {
    this.db.update(t.profiles).set(p).where(eq(t.profiles.userId, userId)).run();
  }
  sessions(userId: string, limit = 500) {
    return this.db.select().from(t.sessions).where(eq(t.sessions.userId, userId)).orderBy(desc(t.sessions.endedAt)).limit(limit).all() as t.Session[];
  }
  addSession(s: t.Session) {
    this.db.insert(t.sessions).values(s).run();
  }
  hands(userId: string, limit = 2000) {
    return this.db.select().from(t.hands).where(eq(t.hands.userId, userId)).orderBy(desc(t.hands.playedAt)).limit(limit).all() as t.Hand[];
  }
  addHand(h: t.Hand) {
    this.db.insert(t.hands).values(h).onConflictDoNothing().run();
    // Step-by-step replays are kept for the newest hands only; results and grades stay for good.
    const old = this.db.select({ id: t.hands.id }).from(t.hands).where(eq(t.hands.userId, h.userId)).orderBy(desc(t.hands.playedAt)).limit(5).offset(KEEP_REPLAYS).all() as { id: string }[];
    for (const { id } of old) this.db.update(t.hands).set({ detail: sql`json_remove(${t.hands.detail}, '$.replay')` }).where(eq(t.hands.id, id)).run();
  }
  save(userId: string) {
    return (this.db.select().from(t.saves).where(eq(t.saves.userId, userId)).get() as { state: unknown } | undefined)?.state ?? null;
  }
  putSave(userId: string, state: unknown, savedAt: number) {
    this.db.insert(t.saves).values({ userId, state, savedAt }).onConflictDoUpdate({ target: t.saves.userId, set: { state, savedAt } }).run();
  }
  clearSave(userId: string) {
    this.db.delete(t.saves).where(eq(t.saves.userId, userId)).run();
  }
  /** Start again: history and ratings go, the account stays. */
  resetProgress(userId: string) {
    this.db.transaction((tx) => {
      tx.delete(t.hands).where(eq(t.hands.userId, userId)).run();
      tx.delete(t.sessions).where(eq(t.sessions.userId, userId)).run();
      tx.delete(t.saves).where(eq(t.saves.userId, userId)).run();
      tx.update(t.profiles).set({ tournamentRating: START_RATING, cashRating: START_RATING, peakRating: START_RATING, tournamentGames: 0, cashGames: 0, coachId: 'mabel' }).where(and(eq(t.profiles.userId, userId))).run();
    });
  }
}
