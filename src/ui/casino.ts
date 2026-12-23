import type { App } from '../app/app';
import { createHouse, HOUSE_SETUP, type HouseSetupChoice, houseRow, keepHouse, savedHouses } from '../app/house';
import { coachesFor, houseCoach } from '../core/casino/coaches';
import { HOUSE_INFO, LEVELS, levelOf } from '../core/casino/levels';
import { HOUSE_GAMES, type HouseId, staked } from '../core/casino/types';
import { choice, confirmSheet, face, h, icon, svg, toast } from './dom';

const usd = (x: number) => `$${x.toLocaleString('en-CA', { maximumFractionDigits: 2 })}`;
const ART: Record<HouseId, string> = {
  blackjack: '<rect x="12" y="9" width="24" height="34" rx="4" fill="#fbf7ee" stroke="#0004" transform="rotate(-9 24 26)"/><rect x="27" y="9" width="24" height="34" rx="4" fill="#fbf7ee" stroke="#0003" transform="rotate(8 39 26)"/><path d="M39 17c-3 4-9 7-9 11.500 0 2.500 2 4.500 4.300 4.500 1.700 0 3-.8 3.800-2-.2 2.300-1 3.600-2.200 4.500h6.200c-1.200-.9-2-2.200-2.200-4.500.8 1.200 2.100 2 3.800 2 2.300 0 4.300-2 4.300-4.500 0-4.500-6-7.500-9-11.500z" fill="#1b1f2a" transform="rotate(8 39 26)"/>',
  roulette: `<circle cx="32" cy="26" r="21" fill="#c99b45"/>${Array.from({ length: 18 }, (_, i) => `<path d="M32 26L${32 + 19.5 * Math.cos((i * Math.PI) / 9)} ${26 + 19.5 * Math.sin((i * Math.PI) / 9)}A19.500 19.500 0 0 1 ${32 + 19.5 * Math.cos(((i + 1) * Math.PI) / 9)} ${26 + 19.5 * Math.sin(((i + 1) * Math.PI) / 9)}z" fill="${i === 0 ? '#1c7a4c' : i % 2 ? '#b3222d' : '#1b1820'}"/>`).join('')}<circle cx="32" cy="26" r="11" fill="#6b3d24"/><circle cx="32" cy="26" r="4" fill="#e2b85a"/><circle cx="45" cy="16" r="2.600" fill="#fff"/>`,
  craps: '<g transform="rotate(-12 22 28)"><rect x="8" y="14" width="27" height="27" rx="6" fill="#c8323a"/><g fill="#fff"><circle cx="15" cy="21" r="2.600"/><circle cx="28" cy="34" r="2.600"/><circle cx="28" cy="21" r="2.600"/><circle cx="15" cy="34" r="2.600"/><circle cx="21.500" cy="27.500" r="2.600"/></g></g><g transform="rotate(14 44 24)"><rect x="33" y="9" width="25" height="25" rx="6" fill="#dd4650"/><g fill="#fff"><circle cx="39.500" cy="15.500" r="2.500"/><circle cx="51.500" cy="27.500" r="2.500"/></g></g>',
  baccarat: '<rect x="8" y="10" width="21" height="30" rx="4" fill="#8cc7f0"/><rect x="35" y="10" width="21" height="30" rx="4" fill="#f0785c"/><text x="18.500" y="32" text-anchor="middle" font-family="Rokkitt Variable, Rokkitt, serif" font-weight="800" font-size="21" fill="#1b1f2a">P</text><text x="45.500" y="32" text-anchor="middle" font-family="Rokkitt Variable, Rokkitt, serif" font-weight="800" font-size="21" fill="#1b1f2a">B</text>',
};
export const houseArt = (g: HouseId) => svg(`<svg viewBox="0 0 64 52" aria-hidden="true">${ART[g]}</svg>`, 'house-art');

/** Pick a table on the casino floor. */
export function casinoScreen(app: App) {
  const kept = app.profile.settings as { house?: { game?: HouseId } & Partial<Record<HouseId, Partial<HouseSetupChoice>>> };
  let game: HouseId = kept.house?.game && HOUSE_GAMES.includes(kept.house.game) ? kept.house.game : 'blackjack';
  const setups = Object.fromEntries(HOUSE_GAMES.map((g) => [g, { ...HOUSE_SETUP, ...kept.house?.[g] }])) as Record<HouseId, HouseSetupChoice>;
  const root = h('main', { class: 'page lobby casino' });
  const sit = async () => {
    const row = houseRow(app, game);
    if (row.save && !(await confirmSheet('Replace your saved session?', `You have a ${HOUSE_INFO[game].name.toLowerCase()} session in progress. Starting a new one drops it without a result.`, 'Start new session'))) return;
    void app.patch({ settings: { ...app.profile.settings, house: { ...setups, game } } });
    row.save = createHouse(game, setups[game], app.me.username);
    await keepHouse(app, game);
    app.go(`casino/${game}`);
  };
  const draw = () => {
    const row = houseRow(app, game);
    const coach = houseCoach(game, row.coachId);
    const c = setups[game];
    const saves = savedHouses(app);
    root.replaceChildren(...[
      h('h1', null, 'Casino floor'),
      h('p', { class: 'fine' }, 'Play money only. The house has the edge in every one of these games, so practise the right plays and the prices. That is what your rating follows.'),
      ...saves.map((s) => h('section', { class: 'resume' }, h('div', null, h('h2', null, HOUSE_INFO[s.g.game].name), h('p', null, `${levelOf(s.g.game, s.g.level).name}, ${s.g.round} ${s.g.round === 1 ? HOUSE_INFO[s.g.game].round : `${HOUSE_INFO[s.g.game].round}s`}. You have ${usd(s.g.seats[0]!.bank + staked(s.g.seats[0]!))}.`)),
        h('button', { class: 'btn primary', 'data-testid': `resume-${s.g.game}`, onclick: () => app.go(`casino/${s.g.game}`) }, 'Resume'))),
      h('div', { class: 'games', role: 'radiogroup', 'aria-label': 'Casino game' }, HOUSE_GAMES.map((x) => h('label', { class: 'game', 'data-testid': `house-${x}` },
        h('input', { type: 'radio', name: 'house', checked: x === game, onchange: () => {
          game = x;
          draw();
          root.querySelector<HTMLInputElement>(`[data-testid=house-${x}] input`)?.focus({ preventScroll: true });
        } }), houseArt(x), h('span', { class: 'game-text' }, h('strong', null, HOUSE_INFO[x].name), h('small', null, HOUSE_INFO[x].blurb), h('small', { class: 'game-rating' }, `Rating ${houseRow(app, x).rating}`))))),
      h('section', { class: 'setup' },
        h('div', { class: 'setup-head' }, h('h2', null, HOUSE_INFO[game].name), h('button', { class: 'coach-chip', onclick: () => app.go(`coaches/${game}`) }, face(coach.id), h('span', null, h('small', null, 'Coach'), coach.name.split(' ')[0]!))),
        h('fieldset', { class: 'levels' }, h('legend', null, 'Table'), LEVELS[game].map((d) => h('label', { class: 'level', 'data-testid': `table-${d.level}` },
          h('input', { type: 'radio', name: 'house-level', checked: d.level === c.level, onchange: () => {
            c.level = d.level;
          } }), h('span', { class: 'pips', 'aria-hidden': 'true' }, Array.from({ length: 5 }, (_, i) => h('i', { class: i < d.level ? 'on' : '' }))),
          h('span', { class: 'level-text' }, h('strong', null, d.name), h('small', null, `${d.blurb} From ${usd(d.min)}.`)), h('span', { class: 'num' }, String(d.rating))))),
        choice('Others at the table', [0, 1, 2, 3, 4].map((n) => ({ value: n, label: String(n) })), c.others, (n) => {
          c.others = n;
        }),
        choice('Bring', [{ value: 40, label: '40 bets' }, { value: 100, label: '100 bets' }, { value: 200, label: '200 bets' }], c.depth, (n) => {
          c.depth = n;
        }),
        h('button', { class: 'btn primary deal', 'data-testid': 'sit', onclick: () => void sit() }, 'Take a seat')),
    ]);
  };
  draw();
  return root;
}

/** Coaches for one casino game. */
export function houseCoachList(app: App, game: HouseId, redraw: () => void) {
  const row = houseRow(app, game);
  const mine = houseCoach(game, row.coachId);
  const next = coachesFor(game).find((c) => c.unlock > row.peak);
  return [
    h('p', null, next ? `Reach a ${HOUSE_INFO[game].name.toLowerCase()} rating of ${next.unlock} to work with ${next.name}. Your best so far is ${row.peak}.` : 'Every coach for this game is available to you.'),
    h('ol', { class: 'coaches' }, coachesFor(game).map((c) => {
      const ok = c.unlock <= row.peak;
      const on = c.id === mine.id;
      return h('li', { class: `coach ${ok ? '' : 'locked'} ${on ? 'mine' : ''}`, 'data-testid': `coach-${c.id}` },
        h('div', { class: 'coach-face' }, face(c.id, '', 'face big'), h('span', { class: 'rank' }, String(c.rank))),
        h('div', { class: 'coach-text' }, h('h2', null, c.name), h('p', { class: 'focus' }, c.focus), h('p', null, c.bio), h('p', { class: 'fine' }, ['', 'Advice shows the pick and the main reasons.', 'Advice shows the full reasoning and the price of each choice.', 'Advice shows everything, down to the cent.'][c.shows]!)),
        ok ? h('button', { class: `btn ${on ? '' : 'primary'}`, disabled: on, 'aria-label': on ? `${c.name} is your coach` : `Choose ${c.name}`, onclick: () => {
          row.coachId = c.id;
          void keepHouse(app, game);
          toast(`${c.name} is now your ${HOUSE_INFO[game].name.toLowerCase()} coach`);
          redraw();
        } }, on ? 'Your coach' : 'Choose') : h('span', { class: 'lock' }, icon('lock'), String(c.unlock)));
    }))];
}
