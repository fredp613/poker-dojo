import type { AuthenticationResponseJSON, PublicKeyCredentialCreationOptionsJSON, PublicKeyCredentialRequestOptionsJSON, RegistrationResponseJSON } from '@simplewebauthn/browser';
import type { AdminKey, InviteRole, NewInvite } from '../auth/invites';
import type { Character } from '../core/mind';
import type { Hand, HouseGame, Invite, Profile, Session } from '../db/schema';
import { type Backend, type Me, type Snapshot, UserError } from './backend';

async function call<T>(method: string, path: string, body?: unknown): Promise<T> {
  const r = await fetch(`./api/${path}`, {
    method, credentials: 'same-origin',
    headers: { 'content-type': 'application/json', 'x-requested-with': 'poker-dojo' },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const data = await r.json().catch(() => ({}));
  if (!r.ok) throw new UserError(data.error ?? 'The server did not answer. Try again.');
  return data as T;
}

export class ServerBackend implements Backend {
  readonly kind = 'server' as const;
  init = () => call<{ me: Me | null }>('GET', 'me').then((r) => r.me);
  login = (username: string, password: string) => call<PublicKeyCredentialRequestOptionsJSON>('POST', 'login', { username, password });
  loginPasskey = (r: AuthenticationResponseJSON) => call<Me>('POST', 'login/passkey', r);
  loginRoot = (breakGlass: string) => call<Me>('POST', 'login/root', { breakGlass });
  checkInvite = (token: string) => call<{ expiresAt: number; role: InviteRole }>('POST', 'redeem/check', { token });
  upgrade = (i: { token: string; code: string; password: string }) => call<Me>('POST', 'upgrade', i);
  adminKey = () => call<{ key: AdminKey | null }>('GET', 'admin-key').then((r) => r.key);
  saveAdminKey = (k: AdminKey) => call<void>('PUT', 'admin-key', { key: k });
  redeem = (i: { token: string; code: string; username: string; password: string }) => call<PublicKeyCredentialCreationOptionsJSON>('POST', 'redeem', i);
  redeemPasskey = (r: RegistrationResponseJSON) => call<Me>('POST', 'redeem/passkey', r);
  logout = () => call<void>('POST', 'logout', {});
  invites = () => call<Invite[]>('GET', 'invites');
  addInvite = (i: NewInvite, note: string) => call<void>('POST', 'invites', { token: i.token, note });
  revokeInvite = (id: string) => call<void>('POST', `invites/${encodeURIComponent(id)}/revoke`, {});
  snapshot = () => call<Snapshot>('GET', 'snapshot');
  hands = () => call<Hand[]>('GET', 'hands');
  saveProfile = (p: Partial<Omit<Profile, 'userId'>>) => call<void>('PATCH', 'profile', p);
  addSession = (s: Omit<Session, 'userId'>) => call<void>('POST', 'sessions', s);
  addHand = (h: Omit<Hand, 'userId'>) => call<void>('POST', 'hands', h);
  putSave = (state: unknown) => call<void>('PUT', 'save', { state });
  clearSave = () => call<void>('DELETE', 'save');
  saveHouse = (g: Omit<HouseGame, 'userId' | 'updatedAt'>) => call<void>('PUT', `house/${g.game}`, g);
  saveCharacters = (list: Character[]) => call<void>('PUT', 'characters', { list });
  resetProgress = () => call<void>('POST', 'reset', {});
}
