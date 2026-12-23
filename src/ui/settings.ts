import type { App } from '../app/app';
import type { Settings } from '../app/settings';
import { designChoices, viewChoices } from './look';
import { choice, confirmSheet, h, toast, toggle } from './dom';

/** Shared by the settings screen and the in-game sheet. */
export function settingsForm(app: App, inGame = false): HTMLElement {
  const S = app.settings;
  const t = (k: keyof Settings, label: string, help = '') => toggle(label, help, S[k] as boolean, (v) => app.set(k, v as never));
  return h('div', { class: 'settings' },
    h('section', null, h('h3', null, 'Live help'),
      t('showWin', 'Win percentage and chip tray', 'Rating gains are about a fifth smaller while this is on.'),
      t('showPrice', 'Price to call', 'The share of the pot you need to break even.'),
      t('showOuts', 'Outs', 'Cards that would put you ahead.'),
      t('showFinish', 'Chances of each hand', 'How often you end with a pair, a flush and so on.'),
      t('readRanges', 'Read the betting', 'On: odds use hands that fit the action. Off: random hands.')),
    h('section', null, h('h3', null, 'Coaching'),
      t('suggest', 'Show the coach’s pick on every turn', 'One tap plays it. Rating gains are about a third smaller while this is on.'),
      t('hints', 'Coach button', 'Opens the full reasoning. If the pick above is off, each use lowers your rating gain a little.'),
      t('coachTalk', 'Comment on my plays'),
      t('revealFolded', 'Show folded hands after each hand')),
    h('section', null, h('h3', null, 'Table'),
      inGame ? null : [h('p', { class: 'fine' }, 'Your default table. You can also try others during a game.'), viewChoices(S.view, (v) => app.set('view', v)), designChoices(S.design, (d) => app.set('design', d))],
      choice('Card faces', [{ value: 'big', label: 'Large' }, { value: 'four', label: 'Four colours' }, { value: 'classic', label: 'Classic' }], S.deck, (v) => app.set('deck', v)),
      choice('Card backs', [{ value: 0, label: 'Plum' }, { value: 1, label: 'Red' }, { value: 2, label: 'Teal' }], S.back, (v) => app.set('back', v)),
      choice('Pace', [{ value: 'relaxed', label: 'Relaxed' }, { value: 'normal', label: 'Normal' }, { value: 'quick', label: 'Quick' }, { value: 'instant', label: 'Instant' }], S.pace, (v) => app.set('pace', v)),
      t('autoDeal', 'Deal the next hand automatically'),
      t('sound', 'Sound')),
    inGame ? null : dataSection(app));
}

function dataSection(app: App) {
  const api = app.api;
  return h('section', null, h('h3', null, 'Your data'),
    api.exportFile ? [
      h('p', null, 'Accounts, ratings and games are stored in this browser only. Save a backup to move to another device or in case the browser clears its storage.'),
      h('div', { class: 'row' }, h('button', { class: 'btn', 'data-testid': 'backup', onclick: () => void backup(app) }, 'Download backup'))] : h('p', null, 'Your ratings and games are stored on the server.'),
    h('div', { class: 'row' }, h('button', { class: 'btn danger', onclick: async () => {
      if (!(await confirmSheet('Start your record again?', 'This erases your ratings, statistics, coaches and saved game. Your account stays. It cannot be undone.', 'Erase my record'))) return;
      await api.resetProgress();
      await app.load(app.me);
      toast('Record erased');
      app.go('play');
    } }, 'Erase my record')));
}

async function backup(app: App) {
  const bytes = await app.api.exportFile!();
  const url = URL.createObjectURL(new Blob([bytes as BlobPart], { type: 'application/vnd.sqlite3' }));
  const a = h('a', { href: url, download: `poker-dojo-${new Date().toISOString().slice(0, 10)}.sqlite` });
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
}

export function settingsScreen(app: App) {
  return h('main', { class: 'page' }, h('h1', null, 'Settings'), settingsForm(app),
    h('section', { class: 'settings' }, h('h3', null, 'Account'), h('p', null, `Signed in as ${app.me.username}.`),
      h('div', { class: 'row' }, h('button', { class: 'btn', 'data-testid': 'signout', onclick: async () => {
        await app.api.logout();
        app.go('signin');
      } }, 'Sign out'))),
    h('p', { class: 'fine' }, 'Practice only: no real money, no prizes. Card faces by Adrian Kennard (CC0). Portraits by Zoish via DiceBear (CC0).'));
}
