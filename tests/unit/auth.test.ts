import { beforeAll, describe, expect, it } from 'vitest';
import { checkSecret, createRoot, fromB64u, hashSecret, randomCode, type RootTrust, sha256, signBytes, toB64u, unlockRoot, utf8 } from '../../src/auth/crypto';
import { checkCode, claimAdminKey, createInvite, readInvite, type Signer, unlockAdmin } from '../../src/auth/invites';
import { passwordProblem, usernameProblem } from '../../src/auth/rules';
import { derToRaw, type StoredKey, verifyAssertion } from '../../src/auth/webauthn';
import shipped from '../../src/config/root-trust.json';

let breakGlass: string;
let trust: RootTrust;
let key: CryptoKey;
let root: Signer;
beforeAll(async () => {
  ({ breakGlass, trust } = await createRoot());
  key = (await unlockRoot(breakGlass, trust))!;
  root = { key, chain: [] };
});

describe('root', () => {
  it('opens with the right key, however it is typed, and nothing else', async () => {
    expect(await unlockRoot(breakGlass.toLowerCase().replaceAll('-', ' '), trust)).not.toBeNull();
    expect(await unlockRoot(`${breakGlass.slice(0, -1)}${breakGlass.endsWith('2') ? '3' : '2'}`, trust)).toBeNull();
    expect(await unlockRoot('', trust)).toBeNull();
  });
  it('hands out a signing key that cannot be exported', async () => {
    await expect(crypto.subtle.exportKey('pkcs8', key)).rejects.toThrow();
  });
  it('ships only public and sealed values', () => {
    expect(Object.keys(shipped).sort()).toEqual(['iv', 'publicKey', 'rounds', 'salt', 'sealed']);
    expect(shipped.publicKey).not.toHaveProperty('d');
    expect(shipped.rounds).toBeGreaterThanOrEqual(600_000);
  });
  it('break-glass keys are long and unambiguous', () => {
    expect(breakGlass.replaceAll('-', '')).toMatch(/^[2-9A-HJKMNP-Z]{30}$/);
    expect(randomCode(2)).toMatch(/^[2-9A-HJKMNP-Z]{4}-[2-9A-HJKMNP-Z]{4}$/);
  });
});

describe('invitations', () => {
  it('round-trips, and needs the matching code', async () => {
    const i = await createInvite(root, 7);
    const r = await readInvite(i.token, trust);
    if (!r.ok) throw new Error(r.why);
    expect(r.invite.id).toBe(i.id);
    expect(await checkCode(r.invite, i.code.toLowerCase())).toBe(true);
    expect(await checkCode(r.invite, 'AAAA-AAAA')).toBe(false);
    expect(i.token).not.toContain(i.code);
  });
  it('expires', async () => {
    const i = await createInvite(root, 1, 'player', 1000);
    expect(await readInvite(i.token, trust, 1000 + 86_400_001)).toEqual({ ok: false, why: 'expired' });
  });
  it('rejects forgeries, edits and junk', async () => {
    const i = await createInvite(root, 7);
    const [body, sig] = i.token.split('.') as [string, string];
    const edited = toB64u(utf8(new TextDecoder().decode(fromB64u(body)).replace(/"exp":\d+/, '"exp":9999999999999')));
    const other = await createRoot();
    const forged = await createInvite({ key: (await unlockRoot(other.breakGlass, other.trust))!, chain: [] }, 7);
    for (const t of [`${edited}.${sig}`, forged.token, body, '', 'a.b', `${i.token}.x`]) expect(await readInvite(t, trust)).toEqual({ ok: false, why: 'invalid' });
  });
});

describe('admins', () => {
  const promote = async (by: Signer, pw = 'password') => {
    const i = await createInvite(by, 7, 'admin');
    const k = (await claimAdminKey(i.token, trust, i.code, pw))!;
    return { i, k, signer: (await unlockAdmin(k, pw))! };
  };
  it('can invite players and other admins, with a chain back to root', async () => {
    const a = await promote(root);
    const b = await promote(a.signer);
    const p = await createInvite(b.signer, 7);
    const r = await readInvite(p.token, trust);
    if (!r.ok) throw new Error(r.why);
    expect(r.role).toBe('player');
    expect(r.ids).toEqual([p.id, b.i.id, a.i.id]); // cancelling any of these cancels it
    expect(await checkCode(r.invite, p.code)).toBe(true);
  });
  it('need the right code and password for their key', async () => {
    const i = await createInvite(root, 7, 'admin');
    expect(i.code).toMatch(/^.{4}-.{4}-.{4}$/);
    expect(await claimAdminKey(i.token, trust, 'AAAA-AAAA-AAAA', 'password')).toBeNull();
    const k = (await claimAdminKey(i.token, trust, i.code, 'password'))!;
    expect(await unlockAdmin(k, 'passwore')).toBeNull();
    expect(JSON.stringify(k)).not.toContain(i.code);
  });
  it('cannot be made from a player invitation or a broken chain', async () => {
    const a = await promote(root);
    const player = await createInvite(root, 7);
    expect(await claimAdminKey(player.token, trust, player.code, 'password')).toBeNull();
    const p = await createInvite(a.signer, 7);
    const [head, cert] = p.token.split('~') as [string, string];
    const stranger = await createRoot();
    const fake = { key: (await unlockRoot(stranger.breakGlass, stranger.trust))!, chain: [cert] };
    for (const t of [head, `${head}~${cert}~${cert}`, `${player.token}~${cert}`, (await createInvite(fake, 7)).token]) expect(await readInvite(t, trust)).toEqual({ ok: false, why: 'invalid' });
  });
  it('still accepts invitations made before roles existed', async () => {
    const i = await createInvite(root, 7);
    const old = JSON.parse(new TextDecoder().decode(fromB64u(i.token.split('.')[0]!)));
    const body = toB64u(utf8(JSON.stringify({ ...old, v: 1, role: undefined })));
    const r = await readInvite(`${body}.${await signBytes(key, utf8(body))}`, trust);
    expect(r).toMatchObject({ ok: true, role: 'player', chain: [] });
  });
});

describe('passwords and names', () => {
  it('hashes with a fresh salt', async () => {
    const [a, b] = [await hashSecret('correct horse'), await hashSecret('correct horse')];
    expect(a.hash).not.toBe(b.hash);
    expect(await checkSecret('correct horse', a.hash, a.salt)).toBe(true);
    expect(await checkSecret('correct horsf', a.hash, a.salt)).toBe(false);
  });
  it('explains what is wrong', () => {
    expect(passwordProblem('short')).toBe('Use at least 8 characters. You have 5.');
    for (const ok of ['password', 'aaaaaaaa', 'fred1234', 'Été à Gatineau', 'abcdef-ghijkl-mnopqr']) expect(passwordProblem(ok)).toBeNull();
    expect(usernameProblem('ROOT')).toMatch(/reserved/);
    expect(usernameProblem('<b>x</b>')).not.toBeNull();
    expect(usernameProblem('two words')).toMatch(/no spaces/);
    for (const ok of ['fp', 'fred_p', 'fred@example.com', 'Rémy']) expect(usernameProblem(ok)).toBeNull();
  });
});

describe('passkey checks in the browser build', () => {
  const E = { challenge: 'Y2hhbGxlbmdl', origin: 'https://example.github.io', rpId: 'example.github.io' };
  const sign = async (o: Partial<{ challenge: string; origin: string; rp: string; flags: number; counter: number; type: string }> = {}) => {
    const pair = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']);
    const client = utf8(JSON.stringify({ type: o.type ?? 'webauthn.get', challenge: o.challenge ?? E.challenge, origin: o.origin ?? E.origin }));
    const auth = new Uint8Array(37);
    auth.set(await sha256(utf8(o.rp ?? E.rpId)));
    auth[32] = o.flags ?? 5;
    new DataView(auth.buffer).setUint32(33, o.counter ?? 7);
    const data = new Uint8Array([...auth, ...(await sha256(client))]);
    const raw = new Uint8Array(await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, pair.privateKey, data));
    const int = (b: Uint8Array) => {
      let v = [...b];
      while (v.length > 1 && v[0] === 0) v = v.slice(1);
      if (v[0]! & 0x80) v = [0, ...v];
      return [2, v.length, ...v];
    };
    const inner = [...int(raw.slice(0, 32)), ...int(raw.slice(32))];
    const stored: StoredKey = { id: 'k', alg: -7, counter: 3, transports: [], publicKey: toB64u(await crypto.subtle.exportKey('spki', pair.publicKey)) };
    const r = { id: 'k', rawId: 'k', type: 'public-key', clientExtensionResults: {}, response: { clientDataJSON: toB64u(client), authenticatorData: toB64u(auth), signature: toB64u(new Uint8Array([0x30, inner.length, ...inner])) } } as const;
    return { r, stored };
  };
  it('accepts a genuine signature and returns the new counter', async () => {
    for (let i = 0; i < 8; i++) {
      const { r, stored } = await sign();
      expect(await verifyAssertion(r, stored, E)).toBe(7);
    }
  });
  it.each([
    ['another challenge', { challenge: 'b3RoZXI' }], ['another site', { origin: 'https://evil.example' }], ['another relying party', { rp: 'evil.example' }],
    ['no user verification', { flags: 1 }], ['the wrong ceremony', { type: 'webauthn.create' }], ['a counter that went backwards', { counter: 2 }],
  ])('refuses %s', async (_n, o) => {
    const { r, stored } = await sign(o);
    await expect(verifyAssertion(r, stored, E)).rejects.toThrow();
  });
  it('refuses a signature from a different key', async () => {
    const [a, b] = [await sign(), await sign()];
    await expect(verifyAssertion(a.r, b.stored, E)).rejects.toThrow(/signature/);
    expect(() => derToRaw(new Uint8Array([1, 2, 3]))).toThrow();
  });
});
