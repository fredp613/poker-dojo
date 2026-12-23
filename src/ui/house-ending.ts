import type { App } from '../app/app';
import { createHouse, type HouseEnding, houseRow, type HouseSave } from '../app/house';
import { characterOf } from '../app/minds';
import { HOUSE_INFO, levelOf } from '../core/casino/levels';
import { specialOf } from '../core/casino/regulars';
import { face, h } from './dom';
import { record } from './player-sheet';
import { gradeMark } from './review';

const usd = (x: number) => `$${Math.abs(x).toLocaleString('en-CA', { minimumFractionDigits: x % 1 ? 2 : 0, maximumFractionDigits: 2 })}`;

export function houseEndingScreen(app: App, s: HouseSave, e: HouseEnding) {
  const g = s.g;
  const info = HOUSE_INFO[g.game];
  const x = e.session;
  const bad = s.marks.filter((m) => m.grade !== 'best' && m.grade !== 'good').sort((a, b) => a.accuracy - b.accuracy).slice(0, 6);
  const asked = s.marks.filter((m) => m.kind === 'question');
  const others = g.seats.slice(1).map((p) => ({ p, net: Math.round((p.bank - p.bought) * 100) / 100 })).sort((a, b) => b.net - a.net);
  return h('main', { class: 'page ending', 'data-testid': 'house-ending' },
    h('h1', null, e.net === 0 ? 'You broke even' : `${e.net > 0 ? 'Up' : 'Down'} ${usd(e.net)}`),
    h('p', null, `${info.name}, ${levelOf(g.game, g.level).name}. ${x.hands} ${x.hands === 1 ? info.round : `${info.round}s`}.`),
    h('div', { class: 'score-row' },
      h('div', { class: 'big-chip', style: { '--v': x.score } }, h('span', null, h('b', { 'data-testid': 'score' }, String(x.score)), 'game score')),
      h('dl', { class: 'facts' },
        h('div', null, h('dt', null, `${info.name} rating`), h('dd', { 'data-testid': 'rating' }, `${x.ratingAfter} `, h('span', { class: e.delta >= 0 ? 'up' : 'down' }, `${e.delta >= 0 ? '+' : ''}${e.delta}`))),
        h('div', null, h('dt', null, 'Accuracy'), h('dd', null, `${Math.round(x.accuracy)}%`)),
        asked.length ? h('div', null, h('dt', null, 'Questions right'), h('dd', null, `${asked.filter((m) => m.grade === 'best').length} of ${asked.length}`)) : null)),
    h('p', { class: 'fine' }, 'The rating follows your decisions and answers. Winning or losing money is mostly luck here, and over time the house always keeps its edge.'),
    e.unlocked.length ? h('section', { class: 'unlocked' }, h('h2', null, e.unlocked.length === 1 ? 'New coach' : 'New coaches'), e.unlocked.map((c) => h('div', { class: 'person' }, face(c.id), h('div', null, h('strong', null, c.name), h('p', null, c.focus))))) : null,
    h('section', null, h('h2', null, 'What to work on'), bad.length ? h('ul', { class: 'fixes' }, bad.map((m) => h('li', null, gradeMark(m.grade), h('div', null, h('p', null, m.what), h('small', null, `${m.kind === 'question' ? 'Answer' : 'Better'}: ${m.better}${m.kind === 'play' && m.cost > 0 ? `. Cost about ${usd(m.cost)}` : ''}`))))) : h('p', null, 'Nothing. A clean session.')),
    others.length ? h('section', null, h('h2', null, 'How the others’ systems did'), h('ul', { class: 'systems' }, others.map(({ p, net }) => h('li', null, face(p.avatar), h('div', null, h('strong', null, `${p.name}: ${specialOf(g.game, p.avatar)?.title.toLowerCase() ?? ''}`), h('small', null, specialOf(g.game, p.avatar)?.truth ?? '')), h('span', { class: `num ${net >= 0 ? 'up' : 'down'}` }, `${net >= 0 ? '+' : '−'}${usd(net)}`)))), h('p', { class: 'fine' }, 'One session proves nothing about a system. Watch them over a few evenings.')) : null,
    e.gained > 0 ? h('section', null, h('h2', null, `You gained ${e.gained} experience`), record(characterOf(app, 'you'))) : null,
    h('div', { class: 'stack-btns' },
      h('button', { class: 'btn primary', 'data-testid': 'again', onclick: () => {
        houseRow(app, g.game).save = createHouse(g.game, { level: g.level, others: g.seats.length - 1, depth: 100 }, app.me.username);
        app.go(`casino/${g.game}`);
      } }, 'Play again'),
      h('button', { class: 'btn', 'data-testid': 'done', onclick: () => app.go('casino') }, 'Done')));
}
