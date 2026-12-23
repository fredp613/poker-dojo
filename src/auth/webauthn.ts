import type { AuthenticationResponseJSON, RegistrationResponseJSON } from '@simplewebauthn/browser';
import { fromB64u, sha256, toB64u, utf8 } from './crypto';

/**
 * Passkey checks for the static build, where there is no server to do them.
 * Follows the WebAuthn Level 3 verification steps for ES256 and RS256 with attestation "none".
 * The Express build uses @simplewebauthn/server instead.
 */
export interface Expect {
  challenge: string;
  origin: string;
  rpId: string;
}

const ES256 = -7;
const RS256 = -257;

async function checkCommon(clientDataB64: string, authData: Uint8Array, type: string, e: Expect) {
  const client = JSON.parse(new TextDecoder().decode(fromB64u(clientDataB64)));
  if (client.type !== type) throw new Error('Wrong passkey response type');
  if (client.challenge !== e.challenge) throw new Error('Passkey challenge does not match');
  if (client.origin !== e.origin) throw new Error('Passkey came from another site');
  if (toB64u(authData.slice(0, 32)) !== toB64u(await sha256(utf8(e.rpId)))) throw new Error('Passkey belongs to another site');
  const flags = authData[32]!;
  if (!(flags & 1)) throw new Error('Passkey was not confirmed');
  if (!(flags & 4)) throw new Error('Passkey did not verify you');
  return new DataView(authData.buffer, authData.byteOffset).getUint32(33);
}

export interface StoredKey {
  id: string;
  publicKey: string;
  alg: number;
  counter: number;
  transports: string[];
}

export async function verifyRegistration(r: RegistrationResponseJSON, e: Expect): Promise<StoredKey> {
  const { publicKey, authenticatorData, publicKeyAlgorithm: alg, clientDataJSON, transports } = r.response;
  if (!publicKey || !authenticatorData || (alg !== ES256 && alg !== RS256)) throw new Error('This passkey type is not supported');
  const counter = await checkCommon(clientDataJSON, fromB64u(authenticatorData), 'webauthn.create', e);
  await importKey(publicKey, alg);
  return { id: r.id, publicKey, alg, counter, transports: transports ?? [] };
}

export async function verifyAssertion(r: AuthenticationResponseJSON, key: StoredKey, e: Expect): Promise<number> {
  if (r.id !== key.id) throw new Error('Unknown passkey');
  const auth = fromB64u(r.response.authenticatorData);
  const counter = await checkCommon(r.response.clientDataJSON, auth, 'webauthn.get', e);
  const hash = await sha256(fromB64u(r.response.clientDataJSON));
  const signed = new Uint8Array(auth.length + hash.length);
  signed.set(auth);
  signed.set(hash, auth.length);
  let sig = fromB64u(r.response.signature);
  if (key.alg === ES256) sig = derToRaw(sig);
  const alg = key.alg === ES256 ? { name: 'ECDSA', hash: 'SHA-256' } : { name: 'RSASSA-PKCS1-v1_5' };
  if (!(await crypto.subtle.verify(alg, await importKey(key.publicKey, key.alg), sig, signed))) throw new Error('Passkey signature is wrong');
  if ((counter > 0 || key.counter > 0) && counter <= key.counter) throw new Error('This passkey may have been copied');
  return counter;
}

const importKey = (spki: string, alg: number) =>
  crypto.subtle.importKey('spki', fromB64u(spki), alg === ES256 ? { name: 'ECDSA', namedCurve: 'P-256' } : { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['verify']);

/** Authenticators sign in ASN.1 DER; WebCrypto wants r and s as two fixed 32-byte numbers. */
export function derToRaw(der: Uint8Array): Uint8Array<ArrayBuffer> {
  const out = new Uint8Array(64);
  if (der[0] !== 0x30) throw new Error('Bad signature');
  let p = 2;
  for (const end of [32, 64]) {
    if (der[p] !== 2) throw new Error('Bad signature');
    const len = der[p + 1]!;
    let v = der.slice(p + 2, p + 2 + len);
    while (v.length > 32 && v[0] === 0) v = v.slice(1);
    if (v.length > 32) throw new Error('Bad signature');
    out.set(v, end - v.length);
    p += 2 + len;
  }
  return out;
}
