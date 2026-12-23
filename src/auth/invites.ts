import { checkSecret, fromB64u, hashSecret, normaliseCode, openKey, randomCode, randomId, type RootTrust, sealKey, type SealedKey, signBytes, toB64u, utf8, verifyBytes } from './crypto';

/**
 * An invitation is a signed token (in the link) plus a short code (sent separately).
 * The signature proves who issued it, so a static site can check it with no server.
 *
 * Admins can invite too. An admin invitation carries a new signing key, locked with the code,
 * and a certificate for it signed by the inviter. Invitations an admin makes include that chain
 * of certificates, which always ends at root: token = body.signature[~certificate…].
 */
export type InviteRole = 'player' | 'admin';

export interface InvitePayload {
  v: 1 | 2;
  id: string;
  iat: number;
  exp: number;
  /** PBKDF2 of the code, so the link alone is not enough. */
  ch: string;
  cs: string;
  role?: InviteRole;
  /** Admin invitations only: the new key (locked with the code) and its certificate. */
  key?: SealedKey;
  cert?: string;
}

interface Certificate {
  /** Same id as the invitation that created it, so cancelling that also cancels the admin. */
  id: string;
  x: string;
  y: string;
}

/** Someone who may invite. Root has an empty chain. */
export interface Signer {
  key: CryptoKey;
  chain: string[];
}

/** An admin's key as kept in the database, locked with their password. */
export interface AdminKey {
  sealed: SealedKey;
  chain: string[];
}

export interface NewInvite {
  id: string;
  role: InviteRole;
  code: string;
  token: string;
  createdAt: number;
  expiresAt: number;
}

const MAX_CHAIN = 5;
const encode = (x: unknown) => toB64u(utf8(JSON.stringify(x)));
const decode = <T>(s: string) => JSON.parse(new TextDecoder().decode(fromB64u(s))) as T;
const sign = async (key: CryptoKey, x: unknown) => {
  const body = encode(x);
  return `${body}.${await signBytes(key, utf8(body))}`;
};

export async function createInvite(by: Signer, days: number, role: InviteRole = 'player', now = Date.now()): Promise<NewInvite> {
  // An admin code unlocks a signing key, so it is longer.
  const code = randomCode(role === 'admin' ? 3 : 2);
  const { hash, salt } = await hashSecret(normaliseCode(code));
  const p: InvitePayload = { v: 2, id: randomId(), iat: now, exp: now + days * 86_400_000, ch: hash, cs: salt, role };
  if (role === 'admin') {
    const pair = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']);
    const { x, y } = await crypto.subtle.exportKey('jwk', pair.publicKey);
    p.cert = await sign(by.key, { id: p.id, x: x!, y: y! } satisfies Certificate);
    p.key = await sealKey(pair.privateKey, normaliseCode(code));
  }
  return { id: p.id, role, code, token: [await sign(by.key, p), ...by.chain].join('~'), createdAt: p.iat, expiresAt: p.exp };
}

export type InviteProblem = 'invalid' | 'expired' | 'code';
export type ReadInvite = { ok: true; invite: InvitePayload; role: InviteRole; /** Certificates behind the inviter, nearest first. */ chain: string[]; /** Cancelling any of these cancels the invitation. */ ids: string[] } | { ok: false; why: InviteProblem };

async function check(part: string, jwk: JsonWebKey): Promise<string | null> {
  const [body, sig, extra] = part.split('.');
  return body && sig && extra === undefined && (await verifyBytes(jwk, sig, utf8(body))) ? body : null;
}

export async function readInvite(token: string, trust: Pick<RootTrust, 'publicKey'>, now = Date.now()): Promise<ReadInvite> {
  const bad = { ok: false, why: 'invalid' } as const;
  try {
    const [first, ...chain] = token.trim().split('~');
    if (!first || chain.length > MAX_CHAIN) return bad;
    // Walk down from root: each certificate names the key that signed the next link.
    let jwk = trust.publicKey;
    const ids: string[] = [];
    for (const c of [...chain].reverse()) {
      const body = await check(c, jwk);
      if (!body) return bad;
      const cert = decode<Certificate>(body);
      jwk = { kty: 'EC', crv: 'P-256', x: cert.x, y: cert.y };
      ids.unshift(cert.id);
    }
    const body = await check(first, jwk);
    if (!body) return bad;
    const invite = decode<InvitePayload>(body);
    if (invite.v !== 1 && invite.v !== 2) return bad;
    const role = invite.role === 'admin' && invite.key && invite.cert ? 'admin' : 'player';
    return invite.exp < now ? { ok: false, why: 'expired' } : { ok: true, invite, role, chain, ids: [invite.id, ...ids] };
  } catch {
    return bad;
  }
}

export const checkCode = (i: InvitePayload, code: string) => checkSecret(normaliseCode(code), i.ch, i.cs);

/** Take the key out of an admin invitation and lock it again with the new admin's own password. */
export async function claimAdminKey(token: string, trust: Pick<RootTrust, 'publicKey'>, code: string, password: string): Promise<AdminKey | null> {
  const r = await readInvite(token, trust);
  if (!r.ok || r.role !== 'admin') return null;
  const key = await openKey(r.invite.key!, normaliseCode(code), true);
  return key && { sealed: await sealKey(key, password), chain: [r.invite.cert!, ...r.chain] };
}

export async function unlockAdmin(k: AdminKey, password: string): Promise<Signer | null> {
  const key = await openKey(k.sealed, password);
  return key && { key, chain: k.chain };
}
