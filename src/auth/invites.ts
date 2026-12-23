import { checkSecret, fromB64u, hashSecret, normaliseCode, randomCode, randomId, type RootTrust, signBytes, toB64u, utf8, verifyBytes } from './crypto';

/**
 * An invitation is a signed token (in the link) plus a short code (sent separately).
 * The signature proves root issued it, so a static site can check it with no server.
 */
export interface InvitePayload {
  v: 1;
  id: string;
  iat: number;
  exp: number;
  /** PBKDF2 of the code, so the link alone is not enough. */
  ch: string;
  cs: string;
}

export interface NewInvite {
  id: string;
  code: string;
  token: string;
  createdAt: number;
  expiresAt: number;
}

export async function createInvite(key: CryptoKey, days: number, now = Date.now()): Promise<NewInvite> {
  const code = randomCode(2);
  const { hash, salt } = await hashSecret(normaliseCode(code));
  const p: InvitePayload = { v: 1, id: randomId(), iat: now, exp: now + days * 86_400_000, ch: hash, cs: salt };
  const body = toB64u(utf8(JSON.stringify(p)));
  return { id: p.id, code, token: `${body}.${await signBytes(key, utf8(body))}`, createdAt: p.iat, expiresAt: p.exp };
}

export type InviteProblem = 'invalid' | 'expired' | 'code';

export async function readInvite(token: string, trust: Pick<RootTrust, 'publicKey'>, now = Date.now()): Promise<{ ok: true; invite: InvitePayload } | { ok: false; why: InviteProblem }> {
  try {
    const [body, sig, extra] = token.trim().split('.');
    if (!body || !sig || extra !== undefined || !(await verifyBytes(trust.publicKey, sig, utf8(body)))) return { ok: false, why: 'invalid' };
    const invite = JSON.parse(new TextDecoder().decode(fromB64u(body))) as InvitePayload;
    if (invite.v !== 1) return { ok: false, why: 'invalid' };
    return invite.exp < now ? { ok: false, why: 'expired' } : { ok: true, invite };
  } catch {
    return { ok: false, why: 'invalid' };
  }
}

export const checkCode = (i: InvitePayload, code: string) => checkSecret(normaliseCode(code), i.ch, i.cs);
