import { index, integer, primaryKey, real, sqliteTable, text } from 'drizzle-orm/sqlite-core';
import type { AdminKey } from '../auth/invites';
import type { Character } from '../core/mind';
import type { Replay } from '../core/replay';

/** One schema, two homes: sql.js inside the browser (GitHub Pages) and better-sqlite3 behind Express. */
export const users = sqliteTable('users', {
  id: text('id').primaryKey(),
  username: text('username').notNull().unique(),
  role: text('role', { enum: ['root', 'admin', 'player'] }).notNull(),
  passwordHash: text('password_hash'),
  passwordSalt: text('password_salt'),
  inviteId: text('invite_id'),
  /** The invitation that made this account an admin, and the admin's locked signing key. */
  adminInviteId: text('admin_invite_id'),
  adminKey: text('admin_key', { mode: 'json' }).$type<AdminKey>(),
  createdAt: integer('created_at').notNull(),
});

export const passkeys = sqliteTable('passkeys', {
  id: text('id').primaryKey(),
  userId: text('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  publicKey: text('public_key').notNull(),
  alg: integer('alg').notNull(),
  counter: integer('counter').notNull().default(0),
  transports: text('transports', { mode: 'json' }).$type<string[]>().notNull(),
  createdAt: integer('created_at').notNull(),
});

export const invites = sqliteTable('invites', {
  id: text('id').primaryKey(),
  note: text('note').notNull(),
  role: text('role', { enum: ['player', 'admin'] }).notNull().default('player'),
  createdBy: text('created_by'),
  createdAt: integer('created_at').notNull(),
  expiresAt: integer('expires_at').notNull(),
  redeemedAt: integer('redeemed_at'),
  redeemedBy: text('redeemed_by'),
  revokedAt: integer('revoked_at'),
});

export const profiles = sqliteTable('profiles', {
  userId: text('user_id').primaryKey().references(() => users.id, { onDelete: 'cascade' }),
  tournamentRating: integer('tournament_rating').notNull(),
  tournamentGames: integer('tournament_games').notNull().default(0),
  cashRating: integer('cash_rating').notNull(),
  cashGames: integer('cash_games').notNull().default(0),
  peakRating: integer('peak_rating').notNull(),
  coachId: text('coach_id').notNull(),
  settings: text('settings', { mode: 'json' }).$type<Record<string, unknown>>().notNull(),
});

export const sessions = sqliteTable('sessions', {
  id: text('id').primaryKey(),
  userId: text('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  variant: text('variant').notNull(),
  mode: text('mode', { enum: ['tournament', 'cash', 'house'] }).notNull(),
  level: integer('level').notNull(),
  players: integer('players').notNull(),
  startedAt: integer('started_at').notNull(),
  endedAt: integer('ended_at').notNull(),
  hands: integer('hands').notNull(),
  place: integer('place'),
  netBb: real('net_bb').notNull(),
  accuracy: real('accuracy').notNull(),
  score: integer('score').notNull(),
  ratingBefore: integer('rating_before').notNull(),
  ratingAfter: integer('rating_after').notNull(),
  assist: real('assist').notNull(),
}, (t) => [index('sessions_user').on(t.userId, t.endedAt)]);

export const hands = sqliteTable('hands', {
  id: text('id').primaryKey(),
  userId: text('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  sessionId: text('session_id').notNull(),
  variant: text('variant').notNull(),
  mode: text('mode', { enum: ['tournament', 'cash'] }).notNull(),
  playedAt: integer('played_at').notNull(),
  netBb: real('net_bb').notNull(),
  vpip: integer('vpip', { mode: 'boolean' }).notNull(),
  pfr: integer('pfr', { mode: 'boolean' }).notNull(),
  bets: integer('bets').notNull(),
  calls: integer('calls').notNull(),
  showdown: integer('showdown', { mode: 'boolean' }).notNull(),
  won: integer('won', { mode: 'boolean' }).notNull(),
  accuracy: real('accuracy'),
  evLossBb: real('ev_loss_bb').notNull(),
  detail: text('detail', { mode: 'json' }).$type<HandDetail>().notNull(),
}, (t) => [index('hands_user').on(t.userId, t.playedAt)]);

export const saves = sqliteTable('saves', {
  userId: text('user_id').primaryKey().references(() => users.id, { onDelete: 'cascade' }),
  savedAt: integer('saved_at').notNull(),
  state: text('state', { mode: 'json' }).$type<unknown>().notNull(),
});

/** Everyone at the table, you included ('you'): personality, experience and record, one JSON object each. */
export const characters = sqliteTable('characters', {
  userId: text('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  id: text('id').notNull(),
  data: text('data', { mode: 'json' }).$type<Character>().notNull(),
  updatedAt: integer('updated_at').notNull(),
}, (t) => [primaryKey({ columns: [t.userId, t.id] })]);

/** Blackjack, roulette, craps and baccarat: each keeps its own rating, coach and game in progress. */
export const houseGames = sqliteTable('house_games', {
  userId: text('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  game: text('game', { enum: ['blackjack', 'roulette', 'craps', 'baccarat', 'five', 'eights', 'last', 'war', 'patience'] }).notNull(),
  rating: integer('rating').notNull(),
  games: integer('games').notNull(),
  peak: integer('peak').notNull(),
  coachId: text('coach_id'),
  save: text('save', { mode: 'json' }).$type<unknown>(),
  updatedAt: integer('updated_at').notNull(),
}, (t) => [primaryKey({ columns: [t.userId, t.game] })]);

export interface DecisionRecord {
  /** Which action of the hand this was. Missing on hands played before replays existed. */
  n?: number;
  need?: number;
  /** The analysed option closest to what was done. */
  chose?: string;
  /** The options considered, best first, valued in big blinds. */
  lines?: { label: string; ev: number; freq: number }[];
  street: string;
  board: string;
  did: string;
  best: string;
  grade: string;
  lossBb: number;
  accuracy: number;
  equity: number;
}
export interface HandDetail {
  no: number;
  hole: string;
  board: string;
  result: string;
  decisions: DecisionRecord[];
  /** Dropped from old hands to keep the database small. */
  replay?: Replay;
}

export type User = typeof users.$inferSelect;
export type Passkey = typeof passkeys.$inferSelect;
export type Invite = typeof invites.$inferSelect;
export type Profile = typeof profiles.$inferSelect;
export type Session = typeof sessions.$inferSelect;
export type HouseGame = typeof houseGames.$inferSelect;
export type Hand = typeof hands.$inferSelect;
