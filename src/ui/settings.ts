import type { App } from '../app/app';
import type { Settings } from '../app/settings';
import { DECKS, type DeckStyle, thumbUrl } from '../table/atlas';
import { CARD_SIZES, type CardSize } from '../table/looks';
import { LANGS } from '../i18n';
import { characterOf, keepCharacters } from '../app/minds';
import { PERSONAS } from '../core/mind';
import { designChoices, viewChoices } from './look';
import { record } from './player-sheet';
import { type ThemeId, themeById, themeFont, THEMES } from './themes';
import { choice, confirmSheet, h, toast, toggle } from './dom';

export function themeChoices(value: ThemeId, pick: (t: ThemeId) => void) {
  for (const t of THEMES) if (t.font) themeFont(t.font.family);
  return h('fieldset', { class: 'themes' }, h('legend', null, 'Theme'), THEMES.map((t) => h('label', { class: 'theme', 'data-testid': `theme-${t.id}` },
    h('input', { type: 'radio', name: 'theme', checked: t.id === value, onchange: () => pick(t.id) }),
    h('span', { class: 'theme-art', 'aria-hidden': 'true', style: { background: `linear-gradient(160deg, ${t.c.base} 0 46%, ${t.c.felt[0]} 46.5%)`, color: t.c.stock, 'font-family': t.font ? `'${t.font.family}'` : 'var(--display)' } }, 'Aces', h('span', null, [t.c.gold, t.c.sky, t.c.panel].map((c) => h('i', { style: { background: c } })))),
    h('strong', null, t.name), h('small', null, t.blurb))));
}

export function deckChoices(value: DeckStyle, pick: (d: DeckStyle) => void) {
  const row = (d: (typeof DECKS)[number]) => h('label', { class: 'deck', 'data-testid': `deck-${d.id}` },
    h('input', { type: 'radio', name: 'deck', checked: d.id === value, onchange: () => pick(d.id) }), h('img', { src: thumbUrl(d.id), alt: '', loading: 'lazy', width: 300, height: 126 }), h('strong', null, d.name), h('small', null, d.blurb));
  return h('fieldset', { class: 'decks' }, h('legend', null, 'Deck'), h('p', { class: 'deck-kind' }, 'Classics'), DECKS.filter((d) => d.kind === 'classic').map(row), h('p', { class: 'deck-kind' }, 'Characters'), DECKS.filter((d) => d.kind === 'themed').map(row));
}

function personality(app: App) {
  const box = h('div', { class: 'traits' });
  const paint = () => box.replaceChildren(record(characterOf(app, 'you')));
  paint();
  return [h('fieldset', { class: 'levels' }, h('legend', null, 'Your personality'), PERSONAS.map((p) => h('label', { class: 'level persona', 'data-testid': `persona-${p.id}` },
    h('input', { type: 'radio', name: 'persona', checked: p.id === app.settings.persona, onchange: () => {
      app.set('persona', p.id);
      void keepCharacters(app, ['you']);
      paint();
    } }), h('span', { class: 'level-text' }, h('strong', null, p.name), h('small', null, p.blurb))))),
  h('p', { class: 'fine' }, 'It sets how your meters move as you win and lose. Experience builds as you play, and makes your nerves steadier.'), box];
}

/** Shared by the settings screen and the in-game sheet. */
export function settingsForm(app: App, inGame = false): HTMLElement {
  const S = app.settings;
  const t = (k: keyof Settings, label: string, help = '') => toggle(label, help, S[k] as boolean, (v) => app.set(k, v as never));
  const deckBox = h('div');
  const drawDecks = () => deckBox.replaceChildren(deckChoices(S.deck, (d) => app.set('deck', d)));
  drawDecks();
  return h('div', { class: 'settings' },
    h('section', null, h('h3', null, 'Language'),
      choice('Language', LANGS.map((l) => ({ value: l.id, label: l.name })), S.language, (v) => app.set('language', v)),
      h('p', { class: 'fine' }, 'The app starts in this language on every device you sign in on.')),
    h('section', null, h('h3', null, 'Look'),
      themeChoices(S.theme, (v) => {
        app.set('theme', v);
        app.set('design', themeById(v).design);
      }),
      h('p', { class: 'fine' }, 'Each theme brings its own table. You can still pick another table design below.'),
      toggle('Colour-blind mode', 'Colours that stay apart for all common kinds of colour blindness, and the four-colour deck.', S.colourSafe, (v) => {
        app.set('colourSafe', v);
        if (v) app.set('deck', 'four');
        drawDecks();
      })),
    h('section', null, h('h3', null, 'Cards'),
      choice('Card size', (Object.keys(CARD_SIZES) as CardSize[]).map((k) => ({ value: k, label: CARD_SIZES[k].name })), S.cardSize, (v) => app.set('cardSize', v)),
      t('peek', 'Keep my cards face down', 'Hold them to lift and look, as at a real table. Drag up to see more.'),
      deckBox,
      choice('Card backs', [{ value: 0, label: 'Plum or themed' }, { value: 1, label: 'Red' }, { value: 2, label: 'Teal' }], S.back, (v) => app.set('back', v))),
    h('section', null, h('h3', null, 'Players'),
      t('moods', 'Players have moods', 'They get tired, angry, nervous or happy as the game goes, and it changes how they act and play. Tap a player to see.'),
      t('questions', 'Dealer’s questions', 'In the casino games, the dealer asks about payouts and odds now and then. Your answers count towards your rating.'),
      t('trash', 'Table talk', 'Jokes and needling. Needs moods.'),
      inGame ? null : personality(app)),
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
      choice('Betting panel', [{ value: 'full' as const, label: 'Full' }, { value: 'slim' as const, label: 'Minimal' }], S.panel, (v) => app.set('panel', v)),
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
