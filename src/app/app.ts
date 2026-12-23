import type { HouseId } from '../core/casino/types';
import type { HouseRow } from './house';
import { type Character, readCharacter } from '../core/mind';
import type { Profile, Session } from '../db/schema';
import type { Backend, Me } from './backend';
import { Brain } from './brain';
import { readSave, type SavedGame } from './session';
import { applyTheme } from '../ui/themes';
import { type Settings, withDefaults } from './settings';

/** Shared state for every screen after sign-in. */
export class App {
  me!: Me;
  profile!: Profile;
  sessions: Session[] = [];
  save: SavedGame | null = null;
  characters = new Map<string, Character>();
  houses = new Map<HouseId, HouseRow>();
  settings: Settings = withDefaults({});
  brain = new Brain();

  constructor(public api: Backend, public go: (route: string) => void) {}

  async load(me: Me) {
    this.me = me;
    const s = await this.api.snapshot();
    this.profile = s.profile;
    this.sessions = s.sessions;
    this.save = readSave(s.save);
    this.settings = withDefaults(s.profile.settings);
    this.houses = new Map((s.houses ?? []).map((x) => [x.game, x]));
    this.characters = new Map((s.characters ?? []).map(readCharacter).filter((c) => c !== null).map((c) => [c.id, c]));
    applyTheme(this.settings.theme, this.settings.colourSafe);
  }
  async patch(p: Partial<Profile>) {
    Object.assign(this.profile, p);
    await this.api.saveProfile(p);
  }
  set<K extends keyof Settings>(k: K, v: Settings[K]) {
    this.settings[k] = v;
    if (k === 'theme' || k === 'colourSafe') applyTheme(this.settings.theme, this.settings.colourSafe);
    void this.patch({ settings: { ...this.profile.settings, revision: this.settings.revision, view: this.settings.view, [k]: v } });
  }
}
