import request from 'supertest';
import { beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../../server/app';
import { createRoot, type RootTrust, unlockRoot } from '../../src/auth/crypto';
import { createInvite } from '../../src/auth/invites';

let trust: RootTrust;
let breakGlass: string;
let key: CryptoKey;
beforeAll(async () => {
  ({ trust, breakGlass } = await createRoot());
  key = (await unlockRoot(breakGlass, trust))!;
});
const H = { 'x-requested-with': 'poker-dojo' };
const make = (authLimit = 1000) => createApp({ dbFile: ':memory:', trust, origin: 'http://localhost:3000', authLimit });
const asRoot = async (app: ReturnType<typeof make>) => {
  const a = request.agent(app.app);
  await a.post('/api/login/root').set(H).send({ breakGlass }).expect(200);
  return a;
};

describe('API', () => {
  it('keeps strangers out', async () => {
    const { app } = make();
    expect((await request(app).get('/api/me')).body).toEqual({ me: null });
    for (const p of ['snapshot', 'hands', 'invites']) await request(app).get(`/api/${p}`).expect(401);
    await request(app).put('/api/save').set(H).send({ state: 1 }).expect(401);
  });
  it('blocks writes without the same-site header', async () => {
    const { app } = make();
    await request(app).post('/api/login/root').send({ breakGlass }).expect(403);
  });
  it('root signs in with break-glass, gets a new session id, and can sign out', async () => {
    const s = make();
    await request(s.app).post('/api/login/root').set(H).send({ breakGlass: 'nope' }).expect(401);
    const a = request.agent(s.app);
    const r = await a.post('/api/login/root').set(H).send({ breakGlass }).expect(200);
    expect(r.headers['set-cookie']![0]).toMatch(/HttpOnly.*SameSite=Strict/i);
    expect((await a.get('/api/me')).body.me).toMatchObject({ username: 'root', role: 'root' });
    await a.post('/api/logout').set(H).send({}).expect(200);
    expect((await a.get('/api/me')).body.me).toBeNull();
  });
  it('saves and returns progress', async () => {
    const a = await asRoot(make());
    await a.put('/api/save').set(H).send({ state: { hello: 1 } }).expect(200);
    await a.patch('/api/profile').set(H).send({ cashRating: 1111, userId: 'someone-else' }).expect(200);
    const r = await a.get('/api/snapshot').expect(200);
    expect(r.body).toMatchObject({ save: { hello: 1 }, profile: { cashRating: 1111 }, sessions: [] });
    await a.delete('/api/save').set(H).expect(200);
    expect((await a.get('/api/snapshot')).body.save).toBeNull();
  });
  it('checks an invitation, its code and the new account before offering a passkey', async () => {
    const s = make();
    const i = await createInvite(key, 1);
    const send = (o: object) => request(s.app).post('/api/redeem').set(H).send({ token: i.token, code: i.code, username: 'sam', password: 'river rat on tilt', ...o });
    await request(s.app).post('/api/redeem/check').set(H).send({ token: i.token }).expect(200);
    await send({ code: 'AAAA-AAAA' }).expect(400);
    await send({ token: `${i.token}x` }).expect(400);
    await send({ username: 'root' }).expect(400);
    await send({ password: 'short' }).expect(400);
    const ok = await send({}).expect(200);
    expect(ok.body).toMatchObject({ rp: { id: 'localhost' }, authenticatorSelection: { userVerification: 'required' } });
    // No account exists until the passkey is confirmed.
    expect(s.store.userByName('sam')).toBeUndefined();
    await request(s.app).post('/api/redeem/passkey').set(H).send({}).expect(400);
  });
  it('honours cancelled invitations', async () => {
    const s = make();
    const a = await asRoot(s);
    const i = await createInvite(key, 1);
    await a.post('/api/invites').set(H).send({ token: i.token, note: 'Sam' }).expect(200);
    expect((await a.get('/api/invites')).body).toMatchObject([{ id: i.id, note: 'Sam' }]);
    await a.post('/api/invites').set(H).send({ token: 'made.up' }).expect(400);
    await a.post(`/api/invites/${i.id}/revoke`).set(H).send({}).expect(200);
    const r = await request(s.app).post('/api/redeem/check').set(H).send({ token: i.token }).expect(400);
    expect(r.body.error).toMatch(/cancelled/);
  });
  it('slows down guessing', async () => {
    const s = make(3);
    for (let i = 0; i < 3; i++) await request(s.app).post('/api/login/root').set(H).send({ breakGlass: 'x' }).expect(401);
    await request(s.app).post('/api/login/root').set(H).send({ breakGlass }).expect(429);
  });
  it('hides internals and answers unknown routes', async () => {
    const s = make();
    const a = await asRoot(s);
    await a.get('/api/nope').expect(404);
    const r = await a.post('/api/sessions').set(H).send({ id: 'x' }).expect(500);
    expect(r.body.error).toBe('Something broke on the server. Try again.');
    expect((await request(s.app).get('/api/me')).headers['x-powered-by']).toBeUndefined();
  });
});
