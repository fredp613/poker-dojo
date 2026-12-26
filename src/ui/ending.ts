import type { App } from '../app/app';
import { createGame, type Ending, type SavedGame } from '../app/session';
import { GRADES, type Grade } from '../core/ai/analysis';
import { VARIANTS } from '../core/variants';
import { face, h } from './dom';
import { characterOf } from '../app/minds';
import { record } from './player-sheet';
import { gradeMark } from './review';
import { ordinal } from './table-screen';

export function endingScreen(app: App, s: SavedGame, e: Ending, gained = 0) {
  const x = e.session;
  const cash = x.mode === 'cash';
  const head = cash ? (x.netBb >= 0 ? `Up ${x.netBb} big blinds` : `Down ${Math.abs(x.netBb)} big blinds`) : x.place === 1 ? 'You won the tournament' : `You finished ${ordinal(x.place!)} of ${x.players}`;
  return h('main', { class: 'page ending', 'data-testid': 'ending' },
    h('h1', null, head),
    h('p', null, `${s.g.manual ? 'Real table. ' : ''}${VARIANTS[s.g.variant].name}, ${x.hands} ${x.hands === 1 ? 'hand' : 'hands'}.`),
    h('div', { class: 'score-row' },
      h('div', { class: 'big-chip', style: { '--v': x.score } }, h('span', null, h('b', { 'data-testid': 'score' }, String(x.score)), 'game score')),
      h('dl', { class: 'facts' },
        h('div', null, h('dt', null, cash ? 'Cash rating' : 'Tournament rating'), h('dd', { 'data-testid': 'rating' }, `${x.ratingAfter} `, h('span', { class: e.delta >= 0 ? 'up' : 'down' }, `${e.delta >= 0 ? '+' : ''}${e.delta}`))),
        h('div', null, h('dt', null, 'Accuracy'), h('dd', null, `${Math.round(x.accuracy)}%`)),
        h('div', null, h('dt', null, 'Hints used'), h('dd', null, String(s.meta.hints))))),
    s.unranked ? h('p', { class: 'fine' }, 'You chose not to count this game, so your rating stays the same.') : null,
    h('p', { class: 'fine' }, 'The game score is three quarters how well you played and one quarter how it turned out.'),
    gained > 0 ? h('section', null, h('h2', null, `You gained ${gained} experience`), record(characterOf(app, 'you'))) : null,
    e.unlocked.length ? h('section', { class: 'unlocked' }, h('h2', null, e.unlocked.length === 1 ? 'New coach' : 'New coaches'), e.unlocked.map((c) => h('div', { class: 'person' }, face(c.id), h('div', null, h('strong', null, c.name), h('p', null, c.focus))))) : null,
    s.meta.accN ? h('section', null, h('h2', null, 'Your decisions'), h('ul', { class: 'grades' }, (Object.keys(GRADES) as Grade[]).map((g) => h('li', null, gradeMark(g), h('span', { class: 'num' }, String(s.meta.grades[g] ?? 0)))))) : null,
    h('div', { class: 'stack-btns' },
      h('button', { class: 'btn primary', 'data-testid': 'review-game', onclick: () => app.go(`review/${x.id}`) }, 'Review this game'),
      h('button', { class: 'btn', 'data-testid': 'again', onclick: () => {
        if (s.g.manual) return app.go('real');
        app.save = createGame({ variant: s.g.variant, mode: s.g.mode, players: s.g.seats.length, level: s.meta.level, pace: s.g.handsPerLevel, depth: s.g.startingStack / s.g.stakes.bb }, app.me.username);
        app.go('table');
      } }, 'Play again'),
      h('button', { class: 'btn', onclick: () => app.go('stats') }, 'See your statistics'),
      h('button', { class: 'btn', 'data-testid': 'done', onclick: () => app.go('play') }, 'Done')));
}
