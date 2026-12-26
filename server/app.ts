import { isHouse } from '../src/core/casino/types';
import { isFamily } from '../src/core/family/types';
import { type Character, readCharacter } from '../src/core/mind';
import { randomBytes } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { generateAuthenticationOptions, generateRegistrationOptions, verifyAuthenticationResponse, verifyRegistrationResponse } from '@simplewebauthn/server';
import Sqlite from 'better-sqlite3';
import { drizzle } from 'drizzle-orm/better-sqlite3';
import express, { type NextFunction, type Request, type Response } from 'express';
import { rateLimit } from 'express-rate-limit';
import session from 'express-session';
import helmet from 'helmet';
import passport from 'passport';
import { Strategy as CustomStrategy } from 'passport-custom';
import { Strategy as LocalStrategy } from 'passport-local';
import { checkSecret, fromB64u, hashSecret, randomId, type RootTrust, toB64u, unlockRoot, utf8 } from '../src/auth/crypto';
import { checkCode, readInvite } from '../src/auth/invites';
import { passwordProblem, usernameProblem } from '../src/auth/rules';
import type { User } from '../src/db/schema';
import { migrate, Store } from '../src/db/store';
import { SqliteSessions } from './sessions';

declare module 'express-session' {
  interface SessionData {
    challenge?: string;
    /** Password accepted, passkey still to come. */
    halfway?: string;
    joining?: User;
  }
}
declare global {
  namespace Express {
    interface User {
      id: string;
      username: string;
      role: 'root' | 'admin' | 'player';
    }
  }
}

export interface Config {
  dbFile: string;
  trust: RootTrust;
  origin: string;
  sessionSecret?: string;
  dist?: string;
  /** Requests allowed per 15 minutes on sign-in routes. */
  authLimit?: number;
}

class HttpError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}


export function createApp(cfg: Config) {
  const raw = new Sqlite(cfg.dbFile);
  raw.pragma('journal_mode = WAL');
  raw.pragma('foreign_keys = ON');
  migrate({ exec: (q) => raw.exec(q), version: () => raw.pragma('user_version', { simple: true }) as number });
  const store = new Store(drizzle(raw));
  /** An admin whose admin invitation was cancelled goes back to being a player. */
  const publicUser = (u: Pick<User, 'id' | 'username' | 'role'> & { adminInviteId?: string | null }): Express.User => ({
    id: u.id, username: u.username, role: u.role === 'admin' && u.adminInviteId && store.invite(u.adminInviteId)?.revokedAt ? 'player' : u.role,
  });
  const rpID = new URL(cfg.origin).hostname;
  const secure = cfg.origin.startsWith('https:');

  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', 1);
  app.use(helmet({
    contentSecurityPolicy: {
      directives: {
        defaultSrc: ["'self'"],
        // The import map is inline, and SQLite is WebAssembly.
        scriptSrc: ["'self'", "'unsafe-inline'", "'wasm-unsafe-eval'", 'https://cdn.jsdelivr.net'],
        connectSrc: ["'self'", 'https://cdn.jsdelivr.net', 'data:', 'blob:'],
        styleSrc: ["'self'", "'unsafe-inline'", 'https://cdn.jsdelivr.net'],
        fontSrc: ["'self'", 'https://cdn.jsdelivr.net'],
        imgSrc: ["'self'", 'data:', 'blob:'],
        workerSrc: ["'self'", 'blob:'],
        upgradeInsecureRequests: secure ? [] : null,
      },
    },
  }));
  app.use(express.json({ limit: '1mb' }));
  app.use(session({
    name: 'pd.sid', secret: cfg.sessionSecret ?? randomBytes(32).toString('hex'), resave: false, saveUninitialized: false, store: new SqliteSessions(raw),
    cookie: { httpOnly: true, sameSite: 'strict', secure, maxAge: 7 * 86_400_000 },
  }));

  // --- Passport -----------------------------------------------------------------------
  const pass = new passport.Passport();
  pass.serializeUser((u, done) => done(null, u.id));
  pass.deserializeUser((id: string, done) => {
    const u = store.userById(id);
    const cancelled = u?.inviteId && store.invite(u.inviteId)?.revokedAt;
    done(null, u && !cancelled ? publicUser(u) : false);
  });

  pass.use('password', new LocalStrategy(async (username, password, done) => {
    try {
      const u = store.userByName(username);
      const ok = await checkSecret(password, u?.passwordHash ?? toB64u(new Uint8Array(32)), u?.passwordSalt ?? toB64u(new Uint8Array(16)));
      done(null, u?.passwordHash && ok && !(u.inviteId && store.invite(u.inviteId)?.revokedAt) ? publicUser(u) : false);
    } catch (e) {
      done(e);
    }
  }));

  pass.use('passkey', new CustomStrategy(async (req, done) => {
    try {
      const { halfway, challenge } = req.session;
      req.session.challenge = undefined; // single use, pass or fail
      const key = halfway && store.passkeysFor(halfway).find((k) => k.id === req.body?.id);
      if (!key || !challenge) return done(null, false);
      const r = await verifyAuthenticationResponse({
        response: req.body, expectedChallenge: challenge, expectedOrigin: cfg.origin, expectedRPID: rpID, requireUserVerification: true,
        credential: { id: key.id, publicKey: fromB64u(key.publicKey), counter: key.counter, transports: key.transports as never },
      });
      if (!r.verified) return done(null, false);
      store.touchPasskey(key.id, r.authenticationInfo.newCounter);
      done(null, publicUser(store.userById(halfway)!));
    } catch {
      done(null, false);
    }
  }));

  pass.use('root', new CustomStrategy(async (req, done) => {
    try {
      if (!(await unlockRoot(String(req.body?.breakGlass ?? ''), cfg.trust))) return done(null, false);
      let u = store.userByName('root');
      if (!u) {
        u = { id: randomId(), username: 'root', role: 'root', passwordHash: null, passwordSalt: null, inviteId: null, adminInviteId: null, adminKey: null, createdAt: Date.now() };
        store.addUser(u);
      }
      done(null, publicUser(u));
    } catch (e) {
      done(e);
    }
  }));

  app.use(pass.initialize());
  app.use(pass.session());

  // --- Routes -------------------------------------------------------------------------
  const api = express.Router();
  // SameSite=Strict plus a header a cross-site form cannot send.
  api.use((req, _res, next) => next(req.method !== 'GET' && req.get('x-requested-with') !== 'poker-dojo' ? new HttpError(403, 'Request blocked.') : undefined));
  const slow = rateLimit({ windowMs: 15 * 60_000, limit: cfg.authLimit ?? 30, standardHeaders: 'draft-7', legacyHeaders: false, message: { error: 'Too many tries. Wait 15 minutes and try again.' } });

  const check = (strategy: string, req: Request, res: Response, fail: string) =>
    new Promise<Express.User>((ok, no) => {
      pass.authenticate(strategy, { session: false }, (e: unknown, u: Express.User | false) => (e ? no(e) : u ? ok(u) : no(new HttpError(401, fail))))(req, res, no);
    });
  /** New session id on sign-in, so a planted cookie is worthless. */
  const signIn = (req: Request, u: Express.User) =>
    new Promise<void>((ok, no) => req.session.regenerate((e) => (e ? no(e) : req.login(u, (e2) => (e2 ? no(e2) : ok())))));
  const need = (inviter = false) => (req: Request, _res: Response, next: NextFunction) =>
    next(!req.user ? new HttpError(401, 'Sign in first.') : inviter && req.user.role === 'player' ? new HttpError(403, 'Only admins can do that.') : undefined);

  api.get('/me', (req, res) => void res.json({ me: req.user ?? null }));

  api.post('/login', slow, async (req, res) => {
    const u = await check('password', req, res, 'Username or password is wrong.');
    const opts = await generateAuthenticationOptions({ rpID, userVerification: 'required', allowCredentials: store.passkeysFor(u.id).map((k) => ({ id: k.id, transports: k.transports as never })) });
    req.session.halfway = u.id;
    req.session.challenge = opts.challenge;
    res.json(opts);
  });
  api.post('/login/passkey', slow, async (req, res) => {
    const u = await check('passkey', req, res, 'That passkey did not work. Start signing in again.');
    await signIn(req, u);
    res.json(u);
  });
  api.post('/login/root', slow, async (req, res) => {
    const u = await check('root', req, res, 'That break-glass key is not right.');
    await signIn(req, u);
    res.json(u);
  });
  api.post('/logout', (req, res, next) => req.session.destroy((e) => (e ? next(e) : void res.clearCookie('pd.sid').json({}))));

  const openInvite = async (token: unknown) => {
    const r = await readInvite(String(token ?? ''), cfg.trust);
    if (!r.ok) throw new HttpError(400, r.why === 'expired' ? 'This invitation has expired. Ask for a new one.' : 'This invitation link is not valid. Ask for a new one.');
    const row = store.invite(r.invite.id);
    // Cancelling an admin's own invitation also cancels everything they signed.
    if (r.ids.some((id) => store.invite(id)?.revokedAt)) throw new HttpError(400, 'This invitation was cancelled. Ask for a new one.');
    if (row?.redeemedAt || store.inviteUsed(r.invite.id)) throw new HttpError(400, 'This invitation has already been used.');
    return r;
  };
  api.post('/redeem/check', slow, async (req, res) => {
    const r = await openInvite(req.body?.token);
    res.json({ expiresAt: r.invite.exp, role: r.role });
  });
  api.post('/redeem', slow, async (req, res) => {
    const { invite, role } = await openInvite(req.body?.token);
    if (!(await checkCode(invite, String(req.body?.code ?? '')))) throw new HttpError(400, 'That code does not match this invitation. Check it and try again.');
    const username = String(req.body?.username ?? '');
    const password = String(req.body?.password ?? '');
    const bad = usernameProblem(username) ?? passwordProblem(password);
    if (bad) throw new HttpError(400, bad);
    if (store.userByName(username)) throw new HttpError(400, 'That username is taken. Pick another.');
    const { hash, salt } = await hashSecret(password);
    const user: User = { id: randomId(), username, role, passwordHash: hash, passwordSalt: salt, inviteId: invite.id, adminInviteId: role === 'admin' ? invite.id : null, adminKey: null, createdAt: Date.now() };
    const opts = await generateRegistrationOptions({ rpName: 'Poker Dojo', rpID, userName: username, userID: utf8(user.id), attestationType: 'none', authenticatorSelection: { residentKey: 'preferred', userVerification: 'required' } });
    // Record the invite now so that finishing can mark it used, even if root made it elsewhere.
    store.addInvite({ id: invite.id, note: '', role, createdBy: null, createdAt: invite.iat, expiresAt: invite.exp });
    req.session.joining = user;
    req.session.challenge = opts.challenge;
    res.json(opts);
  });
  api.post('/redeem/passkey', slow, async (req, res) => {
    const { joining, challenge } = req.session;
    req.session.challenge = undefined;
    if (!joining || !challenge) throw new HttpError(400, 'Open the invitation again.');
    const r = await verifyRegistrationResponse({ response: req.body, expectedChallenge: challenge, expectedOrigin: cfg.origin, expectedRPID: rpID, requireUserVerification: true }).catch(() => null);
    if (!r?.verified || !r.registrationInfo) throw new HttpError(400, 'That passkey could not be confirmed. Open the invitation again.');
    if (store.inviteUsed(joining.inviteId!) || store.invite(joining.inviteId!)?.revokedAt) throw new HttpError(400, 'This invitation has already been used.');
    const c = r.registrationInfo.credential;
    store.addUser(joining, { id: c.id, userId: joining.id, publicKey: toB64u(c.publicKey), alg: 0, counter: c.counter, transports: c.transports ?? [], createdAt: Date.now() });
    await signIn(req, publicUser(joining));
    res.json(publicUser(joining));
  });

  api.post('/upgrade', slow, need(), async (req, res) => {
    const { invite, role } = await openInvite(req.body?.token);
    if (role !== 'admin') throw new HttpError(400, 'This invitation is for a new player, not an admin.');
    if (!(await checkCode(invite, String(req.body?.code ?? '')))) throw new HttpError(400, 'That code does not match this invitation. Check it and try again.');
    const u = store.userById(req.user!.id)!;
    if (!u.passwordHash || !(await checkSecret(String(req.body?.password ?? ''), u.passwordHash, u.passwordSalt!))) throw new HttpError(400, 'That is not the password for this account.');
    store.addInvite({ id: invite.id, note: '', role, createdBy: null, createdAt: invite.iat, expiresAt: invite.exp });
    store.makeAdmin(u.id, invite.id, Date.now());
    const me = publicUser(store.userById(u.id)!);
    await signIn(req, me);
    res.json(me);
  });
  api.get('/admin-key', need(true), (req, res) => void res.json({ key: store.userById(req.user!.id)?.adminKey ?? null }));
  api.put('/admin-key', need(true), (req, res) => {
    const { sealed, chain } = req.body?.key ?? {};
    const text = (x: unknown) => typeof x === 'string' && x.length < 4000;
    if (![sealed?.salt, sealed?.iv, sealed?.data].every(text) || !Array.isArray(chain) || chain.length > 6 || !chain.every(text)) throw new HttpError(400, 'Bad request.');
    store.setAdminKey(req.user!.id, { sealed: { salt: sealed.salt, iv: sealed.iv, data: sealed.data }, chain });
    res.json({});
  });

  api.get('/invites', need(true), (req, res) => void res.json(store.invites(req.user!.role === 'root' ? undefined : req.user!.id)));
  api.post('/invites', need(true), async (req, res) => {
    const r = await readInvite(String(req.body?.token ?? ''), cfg.trust);
    if (!r.ok || r.ids.some((id) => store.invite(id)?.revokedAt)) throw new HttpError(400, 'That invitation was not signed by an admin.');
    store.addInvite({ id: r.invite.id, role: r.role, createdBy: req.user!.id, note: String(req.body?.note ?? '').slice(0, 80), createdAt: r.invite.iat, expiresAt: r.invite.exp });
    res.json({});
  });
  api.post('/invites/:id/revoke', need(true), (req, res) => {
    const id = String(req.params.id);
    if (req.user!.role !== 'root' && store.invite(id)?.createdBy !== req.user!.id) throw new HttpError(403, 'You can only cancel invitations you made.');
    store.revokeInvite(id, Date.now());
    res.json({});
  });

  api.use(need());
  const uid = (req: Request) => req.user!.id;
  api.get('/snapshot', (req, res) => void res.json({ profile: store.profile(uid(req)), sessions: store.sessions(uid(req)), save: store.save(uid(req)), characters: store.characters(uid(req)), houses: store.houseGames(uid(req)) }));
  api.get('/hands', (req, res) => void res.json(store.hands(uid(req))));
  api.patch('/profile', (req, res) => {
    const allowed = ['tournamentRating', 'tournamentGames', 'cashRating', 'cashGames', 'peakRating', 'coachId', 'settings'] as const;
    const patch = Object.fromEntries(allowed.filter((k) => req.body?.[k] !== undefined).map((k) => [k, req.body[k]]));
    if (Object.keys(patch).length) store.saveProfile(uid(req), patch);
    res.json({});
  });
  api.post('/sessions', (req, res) => {
    store.addSession({ ...req.body, userId: uid(req) });
    res.json({});
  });
  api.post('/hands', (req, res) => {
    store.addHand({ ...req.body, userId: uid(req) });
    res.json({});
  });
  api.put('/save', (req, res) => {
    store.putSave(uid(req), req.body?.state ?? null, Date.now());
    res.json({});
  });
  api.delete('/save', (req, res) => {
    store.clearSave(uid(req));
    res.json({});
  });
  api.put('/house/:game', (req, res) => {
    const game = String(req.params.game);
    const { rating, games, peak, coachId, save } = req.body ?? {};
    const whole = (x: unknown): x is number => Number.isInteger(x) && (x as number) >= 0 && (x as number) < 1e6;
    if (!(isHouse(game) || isFamily(game)) || ![rating, games, peak].every(whole)) throw new HttpError(400, 'Bad request.');
    store.saveHouseGame({ userId: uid(req), game, rating, games, peak, coachId: typeof coachId === 'string' ? coachId.slice(0, 20) : null, save: save ?? null, updatedAt: Date.now() });
    res.json({});
  });
  api.put('/characters', (req, res) => {
    const list = Array.isArray(req.body?.list) ? req.body.list.slice(0, 20) : [];
    const clean = list.map((c: unknown) => readCharacter(c)).filter((c: Character | null) => c !== null);
    store.saveCharacters(uid(req), clean, Date.now());
    res.json({});
  });
  api.post('/reset', (req, res) => {
    store.resetProgress(uid(req));
    res.json({});
  });
  api.use((_req, _res, next) => next(new HttpError(404, 'Not found.')));

  app.use('/api', api);
  const dist = cfg.dist;
  if (dist && existsSync(join(dist, 'index.html'))) {
    // The same build serves both homes; this tag tells it a server is present.
    const html = readFileSync(join(dist, 'index.html'), 'utf8').replace('<meta name="backend" content="local">', '<meta name="backend" content="server">');
    app.get(['/', '/index.html'], (_req, res) => void res.type('html').send(html));
    app.use(express.static(dist, { index: false }));
  }
  app.use((e: unknown, _req: Request, res: Response, _next: NextFunction) => {
    const status = e instanceof HttpError ? e.status : ((e as { status?: number }).status ?? 500);
    if (status >= 500) console.error(e);
    res.status(status).json({ error: e instanceof HttpError ? e.message : status < 500 ? 'Bad request.' : 'Something broke on the server. Try again.' });
  });
  return { app, store, sql: raw, close: () => raw.close() };
}
