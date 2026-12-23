/** WebCrypto only, so this file runs unchanged in browsers and Node. */
export const PBKDF2_ROUNDS = 600_000;

type Bytes = Uint8Array<ArrayBuffer>;
const enc = new TextEncoder();
export const utf8 = (s: string): Bytes => enc.encode(s) as Bytes;

export function toB64u(b: ArrayBuffer | Uint8Array): string {
  const u = b instanceof Uint8Array ? b : new Uint8Array(b);
  let s = '';
  for (const x of u) s += String.fromCharCode(x);
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
export function fromB64u(s: string): Bytes {
  const raw = atob(s.replace(/-/g, '+').replace(/_/g, '/'));
  return Uint8Array.from(raw, (c) => c.charCodeAt(0));
}

export const randomBytes = (n: number): Bytes => crypto.getRandomValues(new Uint8Array(n));
export const randomId = () => toB64u(randomBytes(16));

/** No 0/O or 1/I/L to misread. */
const CODE_CHARS = '23456789ABCDEFGHJKMNPQRSTUVWXYZ';
export function randomCode(groups: number, size = 4): string {
  const pick = () => {
    for (;;) {
      const b = randomBytes(1)[0]!;
      if (b < 256 - (256 % CODE_CHARS.length)) return CODE_CHARS[b % CODE_CHARS.length]!;
    }
  };
  return Array.from({ length: groups }, () => Array.from({ length: size }, pick).join('')).join('-');
}
export const normaliseCode = (s: string) => s.toUpperCase().replace(/[^0-9A-Z]/g, '');

async function pbkdf2(secret: string, salt: Bytes, rounds: number): Promise<ArrayBuffer> {
  const k = await crypto.subtle.importKey('raw', utf8(secret), 'PBKDF2', false, ['deriveBits']);
  return crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations: rounds }, k, 256);
}

export async function hashSecret(secret: string, salt = randomBytes(16), rounds = PBKDF2_ROUNDS) {
  return { hash: toB64u(await pbkdf2(secret, salt, rounds)), salt: toB64u(salt) };
}

export async function checkSecret(secret: string, hash: string, salt: string, rounds = PBKDF2_ROUNDS): Promise<boolean> {
  const got = new Uint8Array(await pbkdf2(secret, fromB64u(salt), rounds));
  const want = fromB64u(hash);
  if (got.length !== want.length) return false;
  let diff = 0;
  for (let i = 0; i < got.length; i++) diff |= got[i]! ^ want[i]!;
  return diff === 0;
}

const EC = { name: 'ECDSA', namedCurve: 'P-256' } as const;
const SIGN = { name: 'ECDSA', hash: 'SHA-256' } as const;

/** What ships in the public build. Safe to publish: the private key is useless without the break-glass key. */
export interface RootTrust {
  publicKey: JsonWebKey;
  salt: string;
  iv: string;
  sealed: string;
  rounds: number;
}

async function wrapKey(secret: string, salt: Bytes, rounds: number) {
  return crypto.subtle.importKey('raw', await pbkdf2(normaliseCode(secret), salt, rounds), 'AES-GCM', false, ['encrypt', 'decrypt']);
}

/** Make a new root: a random signing key, sealed with a random break-glass key. */
export async function createRoot(): Promise<{ breakGlass: string; trust: RootTrust }> {
  const breakGlass = randomCode(6, 5); // 30 characters, about 147 bits
  const pair = await crypto.subtle.generateKey(EC, true, ['sign', 'verify']);
  const salt = randomBytes(16);
  const iv = randomBytes(12);
  const pkcs8 = await crypto.subtle.exportKey('pkcs8', pair.privateKey);
  const sealed = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, await wrapKey(breakGlass, salt, PBKDF2_ROUNDS), pkcs8);
  const { kty, crv, x, y } = await crypto.subtle.exportKey('jwk', pair.publicKey);
  return { breakGlass, trust: { publicKey: { kty, crv, x, y }, salt: toB64u(salt), iv: toB64u(iv), sealed: toB64u(sealed), rounds: PBKDF2_ROUNDS } };
}

/** Returns the signing key when the break-glass key is right, otherwise null. */
export async function unlockRoot(breakGlass: string, trust: RootTrust): Promise<CryptoKey | null> {
  try {
    const k = await wrapKey(breakGlass, fromB64u(trust.salt), trust.rounds);
    const pkcs8 = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: fromB64u(trust.iv) }, k, fromB64u(trust.sealed));
    return await crypto.subtle.importKey('pkcs8', pkcs8, EC, false, ['sign']);
  } catch {
    return null;
  }
}

export interface SealedKey {
  salt: string;
  iv: string;
  data: string;
}

/** Lock a signing key with a secret (an invitation code or a password). */
export async function sealKey(key: CryptoKey, secret: string): Promise<SealedKey> {
  const salt = randomBytes(16);
  const iv = randomBytes(12);
  const wrap = await crypto.subtle.importKey('raw', await pbkdf2(secret, salt, PBKDF2_ROUNDS), 'AES-GCM', false, ['encrypt']);
  return { salt: toB64u(salt), iv: toB64u(iv), data: toB64u(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, wrap, await crypto.subtle.exportKey('pkcs8', key))) };
}

export async function openKey(s: SealedKey, secret: string, extractable = false): Promise<CryptoKey | null> {
  try {
    const wrap = await crypto.subtle.importKey('raw', await pbkdf2(secret, fromB64u(s.salt), PBKDF2_ROUNDS), 'AES-GCM', false, ['decrypt']);
    const raw = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: fromB64u(s.iv) }, wrap, fromB64u(s.data));
    return await crypto.subtle.importKey('pkcs8', raw, EC, extractable, ['sign']);
  } catch {
    return null;
  }
}

export const signBytes = async (key: CryptoKey, data: Bytes) => toB64u(await crypto.subtle.sign(SIGN, key, data));
export async function verifyBytes(jwk: JsonWebKey, sig: string, data: Bytes): Promise<boolean> {
  const k = await crypto.subtle.importKey('jwk', jwk, EC, false, ['verify']);
  return crypto.subtle.verify(SIGN, k, fromB64u(sig), data);
}
export const sha256 = async (b: Bytes): Promise<Bytes> => new Uint8Array(await crypto.subtle.digest('SHA-256', b));
