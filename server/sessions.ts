import type { Database } from 'better-sqlite3';
import session from 'express-session';

/** Sign-in sessions kept in the same SQLite file, so a restart does not sign everyone out. */
export class SqliteSessions extends session.Store {
  constructor(private db: Database) {
    super();
    db.exec('CREATE TABLE IF NOT EXISTS http_sessions (sid TEXT PRIMARY KEY, data TEXT NOT NULL, expires INTEGER NOT NULL)');
    setInterval(() => db.open && db.prepare('DELETE FROM http_sessions WHERE expires < ?').run(Date.now()), 3_600_000).unref();
  }
  override get(sid: string, cb: (e: unknown, s?: session.SessionData | null) => void) {
    const r = this.db.prepare('SELECT data FROM http_sessions WHERE sid = ? AND expires > ?').get(sid, Date.now()) as { data: string } | undefined;
    cb(null, r ? JSON.parse(r.data) : null);
  }
  override set(sid: string, s: session.SessionData, cb?: (e?: unknown) => void) {
    const until = s.cookie.expires ? new Date(s.cookie.expires).getTime() : Date.now() + 86_400_000;
    this.db.prepare('INSERT INTO http_sessions VALUES (?, ?, ?) ON CONFLICT(sid) DO UPDATE SET data = excluded.data, expires = excluded.expires').run(sid, JSON.stringify(s), until);
    cb?.();
  }
  override destroy(sid: string, cb?: (e?: unknown) => void) {
    this.db.prepare('DELETE FROM http_sessions WHERE sid = ?').run(sid);
    cb?.();
  }
}
