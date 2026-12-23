import type { Profile, Session } from '../db/schema';
import type { Backend, Me } from './backend';
import { Brain } from './brain';
import { readSave, type SavedGame } from './session';
import { type Settings, withDefaults } from './settings';

/** Shared state for every screen after sign-in. */
export class App {
  me!: Me;
  profile!: Profile;
  sessions: Session[] = [];
  save: SavedGame | null = null;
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
  }
  async patch(p: Partial<Profile>) {
    Object.assign(this.profile, p);
    await this.api.saveProfile(p);
  }
  set<K extends keyof Settings>(k: K, v: Settings[K]) {
    this.settings[k] = v;
    void this.patch({ settings: { ...this.profile.settings, revision: this.settings.revision, view: this.settings.view, [k]: v } });
  }
}
