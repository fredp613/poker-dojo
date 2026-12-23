import type { App } from '../app/app';
import { COACHES, isUnlocked } from '../core/coaches';
import { HOUSE_INFO } from '../core/casino/levels';
import { HOUSE_GAMES, type HouseId, isHouse } from '../core/casino/types';
import { houseCoachList } from './casino';
import { choice, face, h, icon, toast } from './dom';

export function coachesScreen(app: App, start = 'poker') {
  const root = h('main', { class: 'page' });
  let game: 'poker' | HouseId = isHouse(start) ? start : 'poker';
  const tabs = () => choice('Coaches for', [{ value: 'poker' as const, label: 'Poker' }, ...HOUSE_GAMES.map((g) => ({ value: g, label: HOUSE_INFO[g].name }))], game, (g) => {
    game = g as typeof game;
    draw();
  });
  const draw = () => {
    if (game !== 'poker') return root.replaceChildren(h('h1', null, 'Coaches'), tabs(), ...houseCoachList(app, game, draw));
    const peak = app.profile.peakRating;
    const next = COACHES.find((c) => !isUnlocked(c, peak));
    root.replaceChildren(
      h('h1', null, 'Coaches'), tabs(),
      h('p', null, next ? `Reach a rating of ${next.unlock} in tournaments or cash to work with ${next.name}. Your best so far is ${peak}.` : 'Every coach is available to you.'),
      h('ol', { class: 'coaches' }, COACHES.map((c) => {
        const open = isUnlocked(c, peak);
        const mine = c.id === app.profile.coachId;
        return h('li', { class: `coach ${open ? '' : 'locked'} ${mine ? 'mine' : ''}`, 'data-testid': `coach-${c.id}` },
          h('div', { class: 'coach-face' }, face(c.id, '', 'face big'), h('span', { class: 'rank' }, String(c.rank))),
          h('div', { class: 'coach-text' }, h('h2', null, c.name), h('p', { class: 'focus' }, c.focus), h('p', null, c.bio), h('p', { class: 'fine' }, sees(c.sees))),
          open
            ? h('button', { class: `btn ${mine ? '' : 'primary'}`, disabled: mine, 'aria-label': mine ? `${c.name} is your coach` : `Choose ${c.name}`, onclick: () => {
                void app.patch({ coachId: c.id });
                toast(`${c.name} is now your coach`);
                draw();
              } }, mine ? 'Your coach' : 'Choose')
            : h('span', { class: 'lock' }, icon('lock'), String(c.unlock)));
      })));
  };
  draw();
  return root;
}

function sees(s: { odds: boolean; ev: boolean; mix: boolean }) {
  if (s.mix) return 'Hints show the best play, the numbers behind every option, and how often to mix them.';
  if (s.ev) return 'Hints show the best play and what each option is worth.';
  if (s.odds) return 'Hints show the best play and the pot odds.';
  return 'Hints show the best play in plain words.';
}
