import type { App } from '../../app/app';
import { DEFAULT_FAMILY, FAMILY_INFO, FAMILY_LEVELS, familyRow, type FamilySetup, keepFamily, kept, newFamily, savedFamily } from '../../app/family';
import { FAMILY_GAMES, type FamilyId } from '../../core/family/types';
import { COLOURS, SHAPES } from '../../table/colours';
import { choice, confirmSheet, face, h, svg, toggle } from '../dom';
import { pickAny } from './pick';

const card = (x: number, r: number, fill: string, inner: string) => `<g transform="rotate(${r} ${x + 10} 26)"><rect x="${x}" y="10" width="21" height="31" rx="3.500" fill="${fill}" stroke="#0004"/>${inner}</g>`;
const word = (x: number, y: number, t: string, fill: string, size = 17) => `<text x="${x}" y="${y}" text-anchor="middle" font-family="Rokkitt Variable, Rokkitt, serif" font-weight="800" font-size="${size}" fill="${fill}">${t}</text>`;
const P = '#fbf7ee';
const ART: Record<FamilyId, string> = {
  five: card(5, -10, P, word(15.500, 32, 'J', '#b3141f')) + card(21, 0, P, word(31.500, 32, '★', '#1b1820', 15)) + card(37, 10, P, word(47.500, 32, 'A', '#b3141f')),
  eights: card(11, -8, P, word(21.500, 32, '8', '#1b1820', 20)) + card(31, 8, P, word(41.500, 32, '8', '#b3141f', 20)),
  last: [0, 1, 2, 3].map((u) => card(2 + u * 13, -9 + u * 6, COLOURS[u]!.bg, `<g transform="translate(${6.500 + u * 13} 19) scale(.12)"><path d="${SHAPES[u]}" fill="${P}"/></g>`)).join(''),
  war: card(8, -14, P, word(18.500, 32, 'K', '#1b1820')) + card(35, 14, P, word(45.500, 32, 'Q', '#b3141f')),
  patience: [0, 1, 2, 3].map((i) => `<rect x="${5 + i * 14}" y="${7 + i * 5}" width="12" height="17" rx="2" fill="${i % 2 ? '#7d6bb3' : P}" stroke="#0004"/><rect x="${5 + i * 14}" y="${13 + i * 5}" width="12" height="17" rx="2" fill="${P}" stroke="#0004"/>`).join(''),
};
const art = (g: FamilyId) => svg(`<svg viewBox="0 0 64 52" aria-hidden="true">${ART[g]}</svg>`, 'house-art');

const setups = (app: App) => {
  const k = (app.profile.settings as { family?: { game?: FamilyId } & Partial<Record<FamilyId, Partial<FamilySetup>>> }).family;
  return { game: k?.game && FAMILY_GAMES.includes(k.game) ? k.game : ('eights' as FamilyId), all: Object.fromEntries(FAMILY_GAMES.map((g) => [g, { ...structuredClone(DEFAULT_FAMILY[g]), ...k?.[g] }])) as Record<FamilyId, FamilySetup> };
};

/** Start a game with a given setup, asking for the layout first when Solitaire is on a real table. */
export async function startFamily(app: App, game: FamilyId, s: FamilySetup, starter = 0): Promise<boolean> {
  const k = kept(app, game);
  let up: number[] | undefined;
  if (game === 'patience' && s.manual) {
    const got = await pickAny({ title: 'The seven cards showing', note: 'Lay out the game, then tap the face-up cards from left to right.', kind: 'full', n: 7, taken: [] });
    if (!got) return false;
    up = got;
  }
  k.save = newFamily(game, s, app.me.username, up, starter);
  await keepFamily(app, game, k);
  return true;
}
export async function playAgain(app: App, game: FamilyId) {
  const old = kept(app, game).save;
  if (await startFamily(app, game, old?.setup ?? setups(app).all[game])) app.go(`family/${game}`);
  else app.go('family');
}

export function familyScreen(app: App) {
  const { game: g0, all } = setups(app);
  let game = g0;
  let starter = 0;
  const root = h('main', { class: 'page lobby family-lobby' });
  const begin = async () => {
    if (savedFamily(app).some((s) => s.g.game === game) && !(await confirmSheet('Replace your saved game?', 'You have a game in progress. Starting a new one drops it without a result.', 'Start new game'))) return;
    void app.patch({ settings: { ...app.profile.settings, family: { ...all, game } } });
    if (await startFamily(app, game, all[game], starter)) app.go(`family/${game}`);
  };
  const draw = () => {
    const info = FAMILY_INFO[game];
    const s = all[game];
    const names = s.manual && game !== 'patience';
    root.replaceChildren(...[
      h('h1', null, 'Family friendly'),
      h('p', { class: 'fine' }, 'No betting here. Play against the app, or keep track of a game you play with real cards.'),
      ...savedFamily(app).map((x) => h('section', { class: 'resume' }, h('div', null, h('h2', null, FAMILY_INFO[x.g.game].name), h('p', null, x.g.manual ? 'Real cards, in progress.' : 'In progress.')),
        h('button', { class: 'btn primary', 'data-testid': `resume-${x.g.game}`, onclick: () => app.go(`family/${x.g.game}`) }, 'Resume'))),
      h('div', { class: 'games', role: 'radiogroup', 'aria-label': 'Family game' }, FAMILY_GAMES.map((x) => {
        const r = kept(app, x).record;
        return h('label', { class: 'game', 'data-testid': `family-${x}` },
          h('input', { type: 'radio', name: 'family', checked: x === game, onchange: () => {
            game = x;
            starter = 0;
            draw();
            root.querySelector<HTMLInputElement>(`[data-testid=family-${x}] input`)?.focus({ preventScroll: true });
          } }), art(x), h('span', { class: 'game-text' }, h('strong', null, FAMILY_INFO[x].name), h('small', null, FAMILY_INFO[x].blurb),
            r.played ? h('small', { class: 'game-rating' }, `${r.won} won of ${r.played}`, FAMILY_INFO[x].rated ? [h('span', null, '. '), h('span', null, `Rating ${familyRow(app, x).rating}`)] : r.best ? [h('span', null, '. '), h('span', null, `Best: ${r.best} moves`)] : null) : null));
      })),
      h('section', { class: 'setup' },
        h('h2', null, info.name),
        choice('Play', [{ value: 0, label: 'Against the app' }, { value: 1, label: 'With real cards' }].map((o) => (game === 'patience' && !o.value ? { ...o, label: 'On screen' } : o)), s.manual ? 1 : 0, (v) => {
          s.manual = v === 1;
          draw();
        }),
        s.manual ? h('p', { class: 'fine' }, game === 'patience' ? 'Lay out a real game and enter the cards as you turn them. Ask for a hint when you are stuck.' : game === 'war' ? 'Enter the cards as they turn up, and the app keeps count.' : 'Enter your own cards and what the others play. Only you see your hand, and you can ask for a hint on your turn.') : null,
        info.players.length > 1 ? choice('Players', info.players.map((n) => ({ value: n, label: String(n) })), s.players, (n) => {
          s.players = n;
          draw();
        }) : null,
        names ? h('fieldset', { class: 'levels' }, h('legend', null, 'Names, clockwise from your left'), h('div', { class: 'seats' }, Array.from({ length: s.players }, (_, i) => h('div', { class: 'seat-row two' },
          h('label', { class: 'dealer-pick' }, h('input', { type: 'radio', name: 'starter', checked: starter === i, 'aria-label': i ? `Player ${i + 1} ${game === 'five' ? 'deals' : 'starts'}` : game === 'five' ? 'You deal' : 'You start', onchange: () => {
            starter = i;
          } }), h('span', { 'aria-hidden': 'true' }, game === 'five' ? 'D' : '1')),
          i ? h('input', { type: 'text', class: 'name-box', value: s.names[i - 1] ?? '', placeholder: game === 'five' && i === 2 ? 'Your partner' : `Player ${i + 1}`, 'aria-label': `Name of player ${i + 1}`, maxlength: '14', autocomplete: 'off', 'data-testid': `fname-${i}`, oninput: (e: Event) => {
            s.names[i - 1] = (e.target as HTMLInputElement).value;
          } }) : h('span', { class: 'you-row' }, face('you'), h('span', null, 'You'))))),
          game === 'war' ? null : h('p', { class: 'fine' }, game === 'five' ? 'D marks who deals first.' : '1 marks who plays first.')) : null,
        info.targets.length ? choice('Play to', info.targets.map(([value, label]) => ({ value, label })), s.target, (n) => {
          s.target = n;
        }) : null,
        info.extra ? toggle(info.extra[0], info.extra[1], s.extra, (v) => {
          s.extra = v;
        }) : null,
        !s.manual && info.rated ? h('fieldset', { class: 'levels' }, h('legend', null, 'Opponents'), FAMILY_LEVELS.map((d) => h('label', { class: 'level', 'data-testid': `flevel-${d.level}` },
          h('input', { type: 'radio', name: 'family-level', checked: d.level === s.level, onchange: () => {
            s.level = d.level;
          } }), h('span', { class: 'pips', 'aria-hidden': 'true' }, Array.from({ length: 3 }, (_, i) => h('i', { class: i < d.level ? 'on' : '' }))),
          h('span', { class: 'level-text' }, h('strong', null, d.name), h('small', null, d.blurb)), h('span', { class: 'num' }, String(d.rating))))) : null,
        h('button', { class: 'btn primary deal', 'data-testid': 'family-start', onclick: () => void begin() }, 'Start'),
        h('details', null, h('summary', null, 'How to play'), h('ul', { class: 'rules' }, info.rules.map((x) => h('li', null, x))))),
    ].filter((x): x is HTMLElement => !!x));
  };
  draw();
  return root;
}
