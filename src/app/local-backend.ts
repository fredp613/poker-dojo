import type { Character } from '../core/mind';
import type { AuthenticationResponseJSON, RegistrationResponseJSON } from '@simplewebauthn/browser';
import { drizzle } from 'drizzle-orm/sql-js';
import type { Database, SqlJsStatic } from 'sql.js';
import { checkSecret, hashSecret, randomBytes, randomId, type RootTrust, toB64u, unlockRoot, utf8 } from '../auth/crypto';
import { type AdminKey, checkCode, type NewInvite, readInvite } from '../auth/invites';
import { passwordProblem, usernameProblem } from '../auth/rules';
import { verifyAssertion, verifyRegistration } from '../auth/webauthn';
import type { Hand, HouseGame, Profile, Session, User } from '../db/schema';
import { migrate, Store } from '../db/store';
import { type Backend, type Me, UserError } from './backend';

const DB = 'poker-dojo';
const KEEP_SIGNED_IN = 7 * 86_400_000;

function idb<T>(mode: IDBTransactionMode, run: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  return new Promise((ok, no) => {
    const open = indexedDB.open(DB, 1);
    open.onupgradeneeded = () => open.result.createObjectStore('files');
    open.onerror = () => no(open.error);
    open.onsuccess = () => {
      const tx = open.result.transaction('files', mode);
      const req = run(tx.objectStore('files'));
      tx.oncomplete = () => {
        ok(req.result);
        open.result.close();
      };
      tx.onerror = tx.onabort = () => no(tx.error);
    };
  });
}

export const INVITE_ERRORS = {
  invalid: 'This invitation link is not valid. Ask for a new one.',
  expired: 'This invitation has expired. Ask for a new one.',
  code: 'That code does not match this invitation. Check it and try again.',
  used: 'This invitation has already been used on this device. Sign in instead.',
  revoked: 'This invitation was cancelled. Ask for a new one.',
};

export class LocalBackend implements Backend {
  readonly kind = 'local' as const;
  private raw!: Database;
  private store!: Store;
  private me: Me | null = null;
  private pending: { kind: 'login'; user: User; challenge: string } | { kind: 'redeem'; user: User; challenge: string } | null = null;
  private dirty = false;
  private writing: Promise<void> = Promise.resolve();

  constructor(private sql: SqlJsStatic, private trust: RootTrust) {}

  async init() {
    const file = await idb<Uint8Array | undefined>('readonly', (s) => s.get('db'));
    this.open(file);
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'hidden') void this.flush();
    });
    addEventListener('pagehide', () => void this.flush());
    void navigator.storage?.persist?.();
    try {
      const s = JSON.parse(localStorage.getItem('session') ?? 'null') as { id: string; until: number } | null;
      const u = s && s.until > Date.now() ? this.store.userById(s.id) : undefined;
      const off = u ? await this.revoked() : [];
      if (u && !(u.inviteId && off.includes(u.inviteId))) this.me = this.asMe(u, off);
    } catch {
      localStorage.removeItem('session');
    }
    return this.me;
  }

  private open(file?: Uint8Array) {
    const raw = new this.sql.Database(file);
    raw.exec('PRAGMA foreign_keys = ON');
    migrate({ exec: (q) => raw.exec(q), version: () => Number(raw.exec('PRAGMA user_version')[0]!.values[0]![0]) });
    this.raw?.close();
    this.raw = raw;
    this.store = new Store(drizzle(raw));
  }

  /** Coalesce writes: many changes in a row become one save of the database file. */
  private touch() {
    if (this.dirty) return;
    this.dirty = true;
    setTimeout(() => void this.flush(), 80);
  }
  private flush(): Promise<void> {
    if (!this.dirty) return this.writing;
    this.dirty = false;
    const bytes = this.raw.export();
    this.raw.exec('PRAGMA foreign_keys = ON'); // export() resets connection settings
    this.writing = this.writing.catch(() => {}).then(() => idb('readwrite', (s) => s.put(bytes, 'db'))).then(() => {});
    return this.writing;
  }

  private async revoked(): Promise<string[]> {
    try {
      const r = await fetch('./revoked.json', { cache: 'no-cache' });
      return r.ok ? ((await r.json()) as string[]) : [];
    } catch {
      return []; // offline: play on
    }
  }

  private uid() {
    if (!this.me) throw new UserError('Sign in first.');
    return this.me.id;
  }
  /** An admin whose admin invitation was cancelled goes back to being a player. */
  private asMe(u: User, revoked: string[]): Me {
    const id = u.adminInviteId;
    const demoted = u.role === 'admin' && !!id && (revoked.includes(id) || !!this.store.invite(id)?.revokedAt);
    return { id: u.id, username: u.username, role: demoted ? 'player' : u.role };
  }
  private async enter(u: User): Promise<Me> {
    this.me = this.asMe(u, u.role === 'admin' ? await this.revoked() : []);
    this.pending = null;
    localStorage.setItem('session', JSON.stringify({ id: u.id, until: Date.now() + KEEP_SIGNED_IN }));
    return this.me;
  }

  async login(username: string, password: string) {
    const u = this.store.userByName(username);
    // The database belongs to whoever holds this device, so being specific gives nothing away.
    if (!u?.passwordHash) throw new UserError(`There is no account called "${username}" in this browser yet. Tap "I have an invitation" to create it. If you made it on another device, restore a backup.`);
    if (!(await checkSecret(password, u.passwordHash, u.passwordSalt!))) throw new UserError('That password is wrong. Tap Show to check it.');
    if (u.inviteId && (await this.revoked()).includes(u.inviteId)) throw new UserError('Access for this account was cancelled.');
    const challenge = toB64u(randomBytes(32));
    this.pending = { kind: 'login', user: u, challenge };
    return {
      challenge, rpId: location.hostname, userVerification: 'required' as const, timeout: 120_000,
      allowCredentials: this.store.passkeysFor(u.id).map((k) => ({ id: k.id, type: 'public-key' as const, transports: k.transports as never })),
    };
  }

  async loginPasskey(r: AuthenticationResponseJSON) {
    const p = this.pending;
    if (p?.kind !== 'login') throw new UserError('Start signing in again.');
    const key = this.store.passkeysFor(p.user.id).find((k) => k.id === r.id);
    if (!key) throw new UserError('That passkey belongs to a different account.');
    const counter = await verifyAssertion(r, key, { challenge: p.challenge, origin: location.origin, rpId: location.hostname });
    this.store.touchPasskey(key.id, counter);
    this.touch();
    return this.enter(p.user);
  }

  async loginRoot(breakGlass: string) {
    if (!(await unlockRoot(breakGlass, this.trust))) throw new UserError('That break-glass key is not right.');
    let u = this.store.userByName('root');
    if (!u) {
      u = { id: randomId(), username: 'root', role: 'root', passwordHash: null, passwordSalt: null, inviteId: null, adminInviteId: null, adminKey: null, createdAt: Date.now() };
      this.store.addUser(u);
      this.touch();
      await this.flush(); // a reload right after signing in must still find the account
    }
    return this.enter(u);
  }

  private async openInvite(token: string) {
    const r = await readInvite(token, this.trust);
    if (!r.ok) throw new UserError(INVITE_ERRORS[r.why]);
    if (this.store.inviteUsed(r.invite.id)) throw new UserError(INVITE_ERRORS.used);
    const off = await this.revoked();
    if (r.ids.some((id) => off.includes(id) || this.store.invite(id)?.revokedAt)) throw new UserError(INVITE_ERRORS.revoked);
    return r;
  }
  async checkInvite(token: string) {
    const r = await this.openInvite(token);
    return { expiresAt: r.invite.exp, role: r.role };
  }

  async upgrade(i: { token: string; code: string; password: string }) {
    const { invite, role } = await this.openInvite(i.token);
    if (role !== 'admin') throw new UserError('This invitation is for a new player, not an admin.');
    if (!(await checkCode(invite, i.code))) throw new UserError(INVITE_ERRORS.code);
    const u = this.store.userById(this.uid())!;
    if (!u.passwordHash || !(await checkSecret(i.password, u.passwordHash, u.passwordSalt!))) throw new UserError('That is not the password for this account.');
    this.store.makeAdmin(u.id, invite.id, Date.now());
    this.touch();
    return this.enter(this.store.userById(u.id)!);
  }
  async adminKey() {
    return this.store.userById(this.uid())?.adminKey ?? null;
  }
  async saveAdminKey(k: AdminKey) {
    this.store.setAdminKey(this.uid(), k);
    this.touch();
    await this.flush();
  }

  async redeem(i: { token: string; code: string; username: string; password: string }) {
    const { invite, role } = await this.openInvite(i.token);
    if (!(await checkCode(invite, i.code))) throw new UserError(INVITE_ERRORS.code);
    const bad = usernameProblem(i.username) ?? passwordProblem(i.password);
    if (bad) throw new UserError(bad);
    if (this.store.userByName(i.username)) throw new UserError('That username is taken on this device. Pick another.');
    const { hash, salt } = await hashSecret(i.password);
    const user: User = { id: randomId(), username: i.username, role, passwordHash: hash, passwordSalt: salt, inviteId: invite.id, adminInviteId: role === 'admin' ? invite.id : null, adminKey: null, createdAt: Date.now() };
    const challenge = toB64u(randomBytes(32));
    this.pending = { kind: 'redeem', user, challenge };
    return {
      challenge, rp: { id: location.hostname, name: 'Poker Dojo' }, timeout: 120_000, attestation: 'none' as const,
      user: { id: toB64u(utf8(user.id)), name: user.username, displayName: user.username },
      pubKeyCredParams: [{ alg: -7, type: 'public-key' as const }, { alg: -257, type: 'public-key' as const }],
      authenticatorSelection: { residentKey: 'preferred' as const, userVerification: 'required' as const },
    };
  }

  /** The account is only written once the passkey checks out, so no account exists without one. */
  async redeemPasskey(r: RegistrationResponseJSON) {
    const p = this.pending;
    if (p?.kind !== 'redeem') throw new UserError('Open the invitation again.');
    const k = await verifyRegistration(r, { challenge: p.challenge, origin: location.origin, rpId: location.hostname });
    this.store.addUser(p.user, { ...k, userId: p.user.id, createdAt: Date.now() });
    this.touch();
    await this.flush();
    return this.enter(p.user);
  }

  async logout() {
    this.me = null;
    localStorage.removeItem('session');
    await this.flush();
  }

  private inviter() {
    if (!this.me || this.me.role === 'player') throw new UserError('Only admins can manage invitations.');
    return this.me;
  }
  async invites() {
    const me = this.inviter();
    return this.store.invites(me.role === 'root' ? undefined : me.id);
  }
  async addInvite(i: NewInvite, note: string) {
    this.store.addInvite({ id: i.id, note, role: i.role, createdBy: this.inviter().id, createdAt: i.createdAt, expiresAt: i.expiresAt });
    this.touch();
  }
  async revokeInvite(id: string) {
    this.inviter();
    this.store.revokeInvite(id, Date.now());
    this.touch();
  }

  async snapshot() {
    const id = this.uid();
    return { profile: this.store.profile(id), sessions: this.store.sessions(id), save: this.store.save(id), characters: this.store.characters(id), houses: this.store.houseGames(id) };
  }
  async hands() {
    return this.store.hands(this.uid());
  }
  async saveProfile(p: Partial<Omit<Profile, 'userId'>>) {
    this.store.saveProfile(this.uid(), p);
    this.touch();
  }
  async addSession(s: Omit<Session, 'userId'>) {
    this.store.addSession({ ...s, userId: this.uid() });
    this.touch();
  }
  async addHand(h: Omit<Hand, 'userId'>) {
    this.store.addHand({ ...h, userId: this.uid() });
    this.touch();
  }
  async putSave(state: unknown) {
    this.store.putSave(this.uid(), state, Date.now());
    this.touch();
  }
  async clearSave() {
    this.store.clearSave(this.uid());
    this.touch();
  }
  async saveHouse(g: Omit<HouseGame, 'userId' | 'updatedAt'>) {
    this.store.saveHouseGame({ ...g, userId: this.uid(), updatedAt: Date.now() });
    this.touch();
  }
  async saveCharacters(list: Character[]) {
    this.store.saveCharacters(this.uid(), list, Date.now());
    this.touch();
  }
  async resetProgress() {
    this.store.resetProgress(this.uid());
    this.touch();
  }

  async exportFile() {
    const b = this.raw.export();
    this.raw.exec('PRAGMA foreign_keys = ON');
    return b;
  }
  async importFile(b: Uint8Array) {
    if (new TextDecoder().decode(b.slice(0, 15)) !== 'SQLite format 3') throw new UserError('That file is not a Poker Dojo backup.');
    const test = new this.sql.Database(b);
    try {
      if (!test.exec("SELECT 1 FROM sqlite_master WHERE name = 'profiles'").length) throw new UserError('That file is not a Poker Dojo backup.');
    } finally {
      test.close();
    }
    this.open(b);
    this.me = null;
    localStorage.removeItem('session');
    this.touch();
    await this.flush();
  }
}
