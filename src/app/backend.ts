import type { AuthenticationResponseJSON, PublicKeyCredentialCreationOptionsJSON, PublicKeyCredentialRequestOptionsJSON, RegistrationResponseJSON } from '@simplewebauthn/browser';
import type { AdminKey, InviteRole, NewInvite } from '../auth/invites';
import type { Character } from '../core/mind';
import type { Hand, HouseGame, Invite, Profile, Session } from '../db/schema';

export interface Me {
  id: string;
  username: string;
  role: 'root' | 'admin' | 'player';
}
/** Root and admins can invite. */
export const canInvite = (m: Me) => m.role !== 'player';

export interface Snapshot {
  profile: Profile;
  sessions: Session[];
  save: unknown;
  characters: Character[];
  houses: HouseGame[];
}

/** Errors whose message is safe and useful to show the player. */
export class UserError extends Error {}

/**
 * Everything the interface needs from storage and accounts. Two implementations:
 *  - LocalBackend: SQLite compiled to WebAssembly, kept in this browser (GitHub Pages).
 *  - ServerBackend: the Express API, with Passport sessions and a SQLite file.
 */
export interface Backend {
  kind: 'local' | 'server';
  init(): Promise<Me | null>;
  login(username: string, password: string): Promise<PublicKeyCredentialRequestOptionsJSON>;
  loginPasskey(r: AuthenticationResponseJSON): Promise<Me>;
  loginRoot(breakGlass: string): Promise<Me>;
  checkInvite(token: string): Promise<{ expiresAt: number; role: InviteRole }>;
  redeem(i: { token: string; code: string; username: string; password: string }): Promise<PublicKeyCredentialCreationOptionsJSON>;
  redeemPasskey(r: RegistrationResponseJSON): Promise<Me>;
  /** Turn the signed-in account into an admin with an admin invitation. */
  upgrade(i: { token: string; code: string; password: string }): Promise<Me>;
  logout(): Promise<void>;

  /** An admin's signing key, locked with their password. */
  adminKey(): Promise<AdminKey | null>;
  saveAdminKey(k: AdminKey): Promise<void>;

  invites(): Promise<Invite[]>;
  addInvite(i: NewInvite, note: string): Promise<void>;
  revokeInvite(id: string): Promise<void>;

  snapshot(): Promise<Snapshot>;
  hands(): Promise<Hand[]>;
  saveProfile(p: Partial<Omit<Profile, 'userId'>>): Promise<void>;
  addSession(s: Omit<Session, 'userId'>): Promise<void>;
  addHand(h: Omit<Hand, 'userId'>): Promise<void>;
  putSave(state: unknown): Promise<void>;
  clearSave(): Promise<void>;
  saveHouse(g: Omit<HouseGame, 'userId' | 'updatedAt'>): Promise<void>;
  saveCharacters(list: Character[]): Promise<void>;
  resetProgress(): Promise<void>;

  /** Whole-database backup, only where the data lives in this browser. */
  exportFile?(): Promise<Uint8Array>;
  importFile?(b: Uint8Array): Promise<void>;
}
