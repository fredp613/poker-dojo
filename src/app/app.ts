import { DEALERS, HOUSE_COACHES } from '../core/casino/coaches';
import { COACHES } from '../core/coaches';
import { OPPONENTS } from './opponents';
import type { FamilyId } from '../core/family/types';
import type { HouseId } from '../core/casino/types';
import type { HouseRow } from './house';
import { type Character, readCharacter } from '../core/mind';
import type { Profile, Session } from '../db/schema';
import type { Backend, Me } from './backend';
import { Brain } from './brain';
import { readLive, readSave, type SavedGame } from './session';
import { firstLang, keepName, keepNamesIn, language, setLanguage } from '../i18n';
import { applyTheme } from '../ui/themes';
import { type Settings, withDefaults } from './settings';

/** Shared state for every screen after sign-in. */
export class App {
  me!: Me;
  profile!: Profile;
  sessions: Session[] = [];
  save: SavedGame | null = null;
  /** The real-life game being followed, kept beside the practice game. */
  live: SavedGame | null = null;
  characters = new Map<string, Character>();
  houses = new Map<HouseId | FamilyId, HouseRow>();
  settings: Settings = withDefaults({});
  brain = new Brain();

  constructor(public api: Backend, public go: (route: string) => void) {}

  async load(me: Me) {
    this.me = me;
    const s = await this.api.snapshot();
    this.profile = s.profile;
    this.sessions = s.sessions;
    const kept = s.save as { v?: number; auto?: unknown; live?: unknown } | null;
    this.save = readSave(kept?.v === 2 ? kept.auto : kept);
    this.live = readLive(kept?.v === 2 ? kept.live : null);
    this.settings = withDefaults(s.profile.settings);
    this.houses = new Map((s.houses ?? []).map((x) => [x.game, x]));
    this.characters = new Map((s.characters ?? []).map(readCharacter).filter((c) => c !== null).map((c) => [c.id, c]));
    applyTheme(this.settings.theme, this.settings.colourSafe);
    keepName(me.username, ...OPPONENTS.map((o) => o.name), ...Object.values(DEALERS).map((d) => d.name), ...[...COACHES, ...HOUSE_COACHES].flatMap((c) => [c.name, c.name.split(' ')[0]]));
    for (const x of [this.save, this.live, s.houses]) keepNamesIn(x);
    // Someone who has never chosen keeps the language this device is in.
    const chosen = (s.profile.settings as { language?: unknown } | null)?.language;
    this.settings.language = chosen === 'fr' || chosen === 'en' ? chosen : firstLang();
    if (chosen !== this.settings.language) this.set('language', this.settings.language);
    if (this.settings.language !== language()) await setLanguage(this.settings.language);
  }
  /** Store both games in progress. A game out of the running has nothing left to resume. */
  keepGames() {
    keepNamesIn(this.live);
    return this.save || this.live ? this.api.putSave({ v: 2, auto: this.save, live: this.live }) : this.api.clearSave();
  }
  async patch(p: Partial<Profile>) {
    Object.assign(this.profile, p);
    await this.api.saveProfile(p);
  }
  set<K extends keyof Settings>(k: K, v: Settings[K]) {
    this.settings[k] = v;
    if (k === 'theme' || k === 'colourSafe') applyTheme(this.settings.theme, this.settings.colourSafe);
    if (k === 'language') void setLanguage(this.settings.language);
    void this.patch({ settings: { ...this.profile.settings, revision: this.settings.revision, view: this.settings.view, [k]: v } });
  }
}
