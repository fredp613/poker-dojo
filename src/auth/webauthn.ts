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

/** Just enough CBOR to read an attestation object: integers, byte and text strings, arrays and maps. */
function cbor(b: Uint8Array, at = 0): [value: unknown, next: number] {
  const major = b[at]! >> 5;
  let n = b[at++]! & 31;
  if (n >= 24 && n <= 26) {
    const size = 1 << (n - 24);
    n = 0;
    for (let i = 0; i < size; i++) n = n * 256 + b[at++]!;
  } else if (n > 26) throw new Error('Unreadable passkey');
  if (major === 0) return [n, at];
  if (major === 1) return [-1 - n, at];
  if (major === 2) return [b.slice(at, at + n), at + n];
  if (major === 3) return [new TextDecoder().decode(b.slice(at, at + n)), at + n];
  if (major === 4) {
    const out: unknown[] = [];
    for (let i = 0; i < n; i++) {
      const [v, next] = cbor(b, at);
      out.push(v);
      at = next;
    }
    return [out, at];
  }
  if (major === 5) {
    const out = new Map<unknown, unknown>();
    for (let i = 0; i < n; i++) {
      const [k, a1] = cbor(b, at);
      const [v, a2] = cbor(b, a1);
      out.set(k, v);
      at = a2;
    }
    return [out, at];
  }
  throw new Error('Unreadable passkey');
}

/** DER header that turns a raw P-256 point into the SPKI form WebCrypto imports. */
const P256_SPKI = [0x30, 0x59, 0x30, 0x13, 0x06, 0x07, 0x2a, 0x86, 0x48, 0xce, 0x3d, 0x02, 0x01, 0x06, 0x08, 0x2a, 0x86, 0x48, 0xce, 0x3d, 0x03, 0x01, 0x07, 0x03, 0x42, 0x00, 0x04];

/**
 * Reads the key from the attestation object, which every authenticator must send. The easier
 * `publicKey` field is optional, and several password managers leave it out.
 */
export async function verifyRegistration(r: RegistrationResponseJSON, e: Expect): Promise<StoredKey> {
  const { attestationObject, clientDataJSON, transports } = r.response;
  const auth = (cbor(fromB64u(attestationObject))[0] as Map<string, Uint8Array>).get('authData');
  if (!auth) throw new Error('Unreadable passkey');
  const counter = await checkCommon(clientDataJSON, auth, 'webauthn.create', e);
  if (!(auth[32]! & 0x40)) throw new Error('The passkey did not include a key');
  const idLength = (auth[53]! << 8) | auth[54]!;
  const cose = cbor(auth, 55 + idLength)[0] as Map<number, unknown>;
  const alg = cose.get(3);
  let publicKey = r.response.publicKey;
  if (alg === ES256) publicKey = toB64u(new Uint8Array([...P256_SPKI, ...(cose.get(-2) as Uint8Array), ...(cose.get(-3) as Uint8Array)]));
  if (!publicKey || (alg !== ES256 && alg !== RS256)) throw new Error('This passkey type is not supported. Try saving it with another password app.');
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
