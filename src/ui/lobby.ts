import type { App } from '../app/app';
import { createGame, DEFAULT_SETUP, money, type Setup } from '../app/session';
import { DIFFICULTIES } from '../core/ai/bot';
import { coachById } from '../core/coaches';
import { VARIANT_LIST, VARIANTS } from '../core/variants';
import { choice, confirmSheet, face, h } from './dom';

export function lobbyScreen(app: App) {
  const setup: Setup = { ...DEFAULT_SETUP, ...((app.profile.settings as { setup?: Partial<Setup> }).setup ?? {}) };
  const root = h('main', { class: 'page lobby' });
  const remember = () => void app.patch({ settings: { ...app.profile.settings, setup } });
  const deal = async () => {
    if (app.save && !(await confirmSheet('Replace your saved game?', 'You have a game in progress. Starting a new one drops it without a result.', 'Start new game'))) return;
    remember();
    app.save = createGame(setup, app.me.username);
    app.go('table');
  };
  const draw = () => {
    const v = VARIANTS[setup.variant];
    const s = app.save;
    const coach = coachById(app.profile.coachId);
    root.replaceChildren(...[
      h('header', { class: 'ratings' },
        ratingChip('Tournament', app.profile.tournamentRating), ratingChip('Cash', app.profile.cashRating),
        h('button', { class: 'coach-chip', onclick: () => app.go('coaches') }, face(coach.id), h('span', null, h('small', null, 'Coach'), coach.name.split(' ')[0]!))),
      s ? h('section', { class: 'resume' }, h('div', null, h('h2', null, VARIANTS[s.g.variant].name), h('p', null, `${s.g.mode === 'cash' ? 'Cash game' : 'Tournament'}, hand ${s.g.handNo}. You have ${money(s.g, s.g.seats[s.g.hero]!.stack + s.g.seats[s.g.hero]!.bet)}.`)),
        h('button', { class: 'btn primary', 'data-testid': 'resume', onclick: () => app.go('table') }, 'Resume')) : null,
      app.live ? h('section', { class: 'resume' }, h('div', null, h('h2', null, 'Your real table'), h('p', null, `${VARIANTS[app.live.g.variant].name}, hand ${app.live.g.handNo}. You have ${money(app.live.g, app.live.g.seats[app.live.g.hero]!.stack + app.live.g.seats[app.live.g.hero]!.bet)}.`)),
        h('button', { class: 'btn primary', 'data-testid': 'resume-real', onclick: () => app.go('real/table') }, 'Resume'))
        : h('section', { class: 'resume' }, h('div', null, h('h2', null, 'Playing in real life?'), h('p', null, 'Enter the cards and bets from your own table, and your coach follows along.')),
          h('button', { class: 'btn', 'data-testid': 'real', onclick: () => app.go('real') }, 'Set up')),
      h('h1', null, 'Pick a game'),
      h('div', { class: 'games', role: 'radiogroup', 'aria-label': 'Poker game' }, VARIANT_LIST.map((x) => h('label', { class: 'game', 'data-testid': `game-${x.id}` },
        h('input', { type: 'radio', name: 'game', checked: x.id === setup.variant, onchange: () => {
          setup.variant = x.id;
          draw();
          root.querySelector<HTMLInputElement>(`[data-testid=game-${x.id}] input`)?.focus({ preventScroll: true });
        } }),
        h('span', { class: `fan k${x.hole}`, 'aria-hidden': 'true' }, Array.from({ length: x.family === 'stud' ? 7 : x.hole }, (_, i) => h('i', { class: x.family === 'stud' && i > 1 && i < 6 ? 'up' : '' }))),
        h('span', { class: 'game-text' }, h('strong', null, x.name), h('small', null, x.blurb))))),
      h('section', { class: 'setup' },
        h('h2', null, v.name),
        choice('Play for', [{ value: 'tournament' as const, label: 'Tournament' }, { value: 'cash' as const, label: 'Cash game' }], setup.mode, (m) => {
          setup.mode = m;
          draw();
        }),
        h('p', { class: 'fine' }, setup.mode === 'tournament' ? 'One table, 1,500 chips each, rising blinds. Last player standing wins.' : 'Play money. Blinds never rise, chips are worth face value, and you can leave any time.'),
        choice('Players', [2, 3, 4, 5, 6].map((n) => ({ value: n, label: String(n) })), setup.players, (n) => {
          setup.players = n;
        }),
        setup.mode === 'tournament'
          ? choice('Blinds go up every', [{ value: 5, label: '5 hands' }, { value: 8, label: '8 hands' }, { value: 12, label: '12 hands' }], setup.pace, (n) => {
              setup.pace = n;
            })
          : choice('Starting stack', [{ value: 40, label: '$400' }, { value: 100, label: '$1,000' }, { value: 200, label: '$2,000' }], setup.depth, (n) => {
              setup.depth = n;
            }),
        h('fieldset', { class: 'levels' }, h('legend', null, 'Opponents'), DIFFICULTIES.map((d) => h('label', { class: 'level', 'data-testid': `level-${d.level}` },
          h('input', { type: 'radio', name: 'level', checked: d.level === setup.level, onchange: () => {
            setup.level = d.level;
          } }),
          h('span', { class: 'pips', 'aria-hidden': 'true' }, Array.from({ length: 5 }, (_, i) => h('i', { class: i < d.level ? 'on' : '' }))),
          h('span', { class: 'level-text' }, h('strong', null, d.name), h('small', null, d.blurb)), h('span', { class: 'num' }, String(d.rating))))),
        h('button', { class: 'btn primary deal', 'data-testid': 'deal', onclick: () => void deal() }, 'Deal me in')),
    ].filter((x): x is HTMLElement => !!x));
  };
  draw();
  return root;
}

const ratingChip = (label: string, n: number) => h('div', { class: 'rating-chip' }, h('small', null, label), h('b', null, String(n)));
