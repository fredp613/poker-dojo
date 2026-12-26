import './ui/styles.css';
import { type Backend, canInvite, type Me } from './app/backend';
import { App } from './app/app';
import { LocalBackend } from './app/local-backend';
import { ServerBackend } from './app/server-backend';
import { loadSql } from './app/sql';
import trust from './config/root-trust.json';
import { firstLang, missing, setLanguage } from './i18n';
import { coachesScreen } from './ui/coaches';
import { h, icon, type ICONS } from './ui/dom';
import { redeemScreen, rootScreen, signInScreen, upgradeScreen } from './ui/gate';
import { forgetKey, invitesScreen } from './ui/invites';
import { lobbyScreen } from './ui/lobby';
import { gameReviewScreen, HandPlayer } from './ui/game-review';
import { houseRow, readHouseSave } from './app/house';
import { isHouse } from './core/casino/types';
import { casinoScreen } from './ui/casino';
import { realSetupScreen } from './ui/real-setup';
import { RealTable } from './ui/real-table';
import { familyGame, kept } from './app/family';
import { FiveTable } from './ui/family/five';
import { familyScreen, playAgain } from './ui/family/lobby';
import { PatienceTable } from './ui/family/patience';
import { ShedTable } from './ui/family/shed';
import { WarTable } from './ui/family/war';
import { HouseScreen } from './ui/house-screen';
import { progressBar } from './ui/progress';
import { settingsScreen } from './ui/settings';
import { statsScreen } from './ui/stats';
import { lastTheme } from './ui/themes';
import { TableScreen } from './ui/table-screen';

const root = document.getElementById('app')!;
let api: Backend;
let app: App | null = null;
let table: { destroy(): void } | null = null;

const go = (route: string) => {
  if (location.hash === `#/${route}`) route_();
  else location.hash = `#/${route}`;
};

async function enter(me: Me) {
  app = new App(api, go);
  await app.load(me);
  go('play');
}

const TABS: [string, string, keyof typeof ICONS][] = [['play', 'Poker', 'play'], ['casino', 'Casino', 'casino'], ['family', 'Family', 'family'], ['coaches', 'Coaches', 'coach'], ['stats', 'Stats', 'stats'], ['settings', 'Settings', 'settings']];

function shell(active: string, screen: HTMLElement) {
  const tabs = canInvite(app!.me) ? [...TABS, ['invites', 'Invite', 'invite'] as const] : TABS;
  root.replaceChildren(h('div', { class: 'shell' }, h('nav', { class: 'tabs', 'aria-label': 'Main' }, tabs.map(([r, label, i]) => h('a', { href: `#/${r}`, 'aria-current': r === active ? 'page' : undefined, 'data-testid': `tab-${r}` }, icon(i), h('span', null, label)))), screen));
  scrollTo(0, 0);
}

function route_() {
  const [name = '', ...rest] = location.hash.replace(/^#\/?/, '').split('/');
  if (table) {
    table.destroy();
    table = null;
  }
  document.querySelectorAll('dialog').forEach((d) => d.remove());
  if (name === 'signin') {
    app = null;
    forgetKey();
  }
  if (name === 'redeem' && rest.length && app && app.me.role !== 'root') return root.replaceChildren(upgradeScreen(api, app.me, rest.join('/'), enter, go));
  if (name === 'redeem') return root.replaceChildren(redeemScreen(api, rest.join('/'), enter, go));
  if (!app) return root.replaceChildren(name === 'root' ? rootScreen(api, enter, go) : signInScreen(api, enter, go));
  switch (name) {
    case 'table':
      if (!app.save) return go('play');
      {
        const t = new TableScreen(app, app.save);
        table = t;
        root.replaceChildren(t.el);
        void t.start();
      }
      return;
    case 'real': {
      if (rest[0] !== 'table' || !app.live) return shell('play', realSetupScreen(app));
      const t = new RealTable(app, app.live);
      table = t;
      root.replaceChildren(t.el);
      void t.start();
      return;
    }
    case 'review': {
      const [id = '', no] = rest;
      if (!no) return shell('stats', gameReviewScreen(app, id));
      const p = new HandPlayer(app, id, Number(no));
      table = p;
      root.replaceChildren(p.el);
      void p.start();
      return;
    }
    case 'casino': {
      const [g = ''] = rest;
      const save = isHouse(g) ? readHouseSave(houseRow(app, g).save) : null;
      if (!save) return shell(name, casinoScreen(app));
      const t = new HouseScreen(app, save);
      table = t;
      root.replaceChildren(t.el);
      void t.start();
      return;
    }
    case 'family': {
      const g = familyGame(rest[0] ?? '');
      if (g && rest[1] === 'again') return void playAgain(app, g);
      const save = g ? kept(app, g).save : null;
      if (!g || !save || save.done) return shell(name, familyScreen(app));
      const t = new { five: FiveTable, eights: ShedTable, last: ShedTable, war: WarTable, patience: PatienceTable }[g](app, save);
      table = t;
      root.replaceChildren(t.el);
      void t.start();
      return;
    }
    case 'coaches':
      return shell(name, coachesScreen(app, rest[0]));
    case 'stats':
      return shell(name, statsScreen(app));
    case 'settings':
      return shell(name, settingsScreen(app));
    case 'invites':
      return canInvite(app.me) ? shell(name, invitesScreen(app)) : go('play');
    default:
      return shell('play', lobbyScreen(app));
  }
}

lastTheme();
// Lets a test, or a curious translator in the console, list text with no translation.
Object.assign(window, { dojoMissing: missing });

async function boot() {
  await setLanguage(firstLang());
  const mode = document.querySelector<HTMLMetaElement>('meta[name=backend]')?.content;
  const bar = progressBar('Setting the table');
  document.querySelector('.boot')?.replaceChildren(bar.el);
  bar.set(0.35);
  api = mode === 'server' ? new ServerBackend() : new LocalBackend(await loadSql((x) => bar.set(0.35 + x * 0.5)), trust);
  bar.set(0.9, 'Finding your seat');
  const me = await api.init();
  if (me) {
    app = new App(api, go);
    await app.load(me);
  }
  addEventListener('hashchange', route_);
  route_();
  if ('serviceWorker' in navigator && import.meta.env.PROD) void navigator.serviceWorker.register('./sw.js').catch(() => {});
}

boot().catch((e) => {
  console.error(e);
  root.replaceChildren(h('main', { class: 'gate' }, h('div', { class: 'gate-panel' }, h('h1', null, 'Poker Dojo could not start'),
    h('p', null, 'It needs a connection the first time, to download the game engine and database. Check your connection, then reload.'),
    h('button', { class: 'btn primary', onclick: () => location.reload() }, 'Reload'))));
});
