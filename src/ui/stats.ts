import type { App } from '../app/app';
import { leaks, ratingLine, summarise } from '../app/stats';
import { GRADES, type Grade } from '../core/ai/analysis';
import { DIFFICULTIES } from '../core/ai/bot';
import { START_RATING } from '../core/rating';
import { type VariantId, VARIANTS } from '../core/variants';
import { HOUSE_INFO, levelOf } from '../core/casino/levels';
import { HOUSE_GAMES, type HouseId } from '../core/casino/types';
import type { Hand } from '../db/schema';
import { choice, h, sheet } from './dom';
import { characterOf } from '../app/minds';
import { record } from './player-sheet';
import { gradeMark, handReview } from './review';
import { ordinal } from './table-screen';
import { ratingChart } from './chart';

const pct = (x: number) => `${Math.round(x * 100)}%`;
const signed = (x: number) => `${x > 0 ? '+' : ''}${x.toFixed(1)}`;

/** Ratings and sessions for the casino games. */
function houseView(app: App): HTMLElement[] {
  const played = app.sessions.filter((x) => x.mode === 'house');
  if (!played.length) return [h('p', null, 'Finish a session on the casino floor to see it here.')];
  const games = HOUSE_GAMES.filter((g) => played.some((x) => x.variant === g));
  return [
    h('section', { class: 'charts' }, games.map((g) => ratingChart(played.filter((x) => x.variant === g).sort((a, b) => a.endedAt - b.endedAt).map((x) => ({ at: x.endedAt, rating: x.ratingAfter })), START_RATING, `${HOUSE_INFO[g].name} rating`))),
    h('section', null, h('h2', null, 'By game'), h('div', { class: 'scroll' }, h('table', { class: 'data' }, h('thead', null, h('tr', null, ['Game', 'Rounds', 'Accuracy', 'Net bets'].map((t) => h('th', null, t)))),
      h('tbody', null, games.map((g) => {
        const xs = played.filter((x) => x.variant === g);
        const n = xs.reduce((a, x) => a + x.hands, 0);
        return h('tr', null, h('th', { scope: 'row' }, HOUSE_INFO[g].name), h('td', { class: 'num' }, String(n)), h('td', { class: 'num' }, `${Math.round(xs.reduce((a, x) => a + x.accuracy * x.hands, 0) / Math.max(1, n))}%`), h('td', { class: 'num' }, signed(xs.reduce((a, x) => a + x.netBb, 0))));
      })))), h('p', { class: 'fine' }, 'Net is counted in table minimums.')),
    h('section', null, h('h2', null, 'Finished sessions'), h('div', { class: 'scroll' }, h('table', { class: 'data' }, h('thead', null, h('tr', null, ['Table', 'Net bets', 'Score', 'Rating'].map((t) => h('th', null, t)))),
      h('tbody', null, played.slice(0, 25).map((x) => h('tr', null, h('th', { scope: 'row' }, HOUSE_INFO[x.variant as HouseId].name, h('small', null, levelOf(x.variant as HouseId, x.level).name)), h('td', { class: 'num' }, signed(x.netBb)), h('td', { class: 'num' }, String(x.score)), h('td', { class: 'num' }, `${x.ratingAfter} (${x.ratingAfter - x.ratingBefore >= 0 ? '+' : ''}${x.ratingAfter - x.ratingBefore})`))))))),
  ];
}

export function statsScreen(app: App) {
  const root = h('main', { class: 'page stats' }, h('h1', null, 'Statistics'), h('p', { class: 'waiting' }, 'Adding up your hands'));
  void app.api.hands().then((all) => {
    if (!all.length && !app.sessions.some((x) => x.mode === 'house')) {
      root.replaceChildren(h('h1', null, 'Statistics'), h('p', null, 'Play your first hand and your numbers will appear here.'), h('button', { class: 'btn primary', onclick: () => app.go('play') }, 'Pick a game'));
      return;
    }
    let mode: 'all' | 'tournament' | 'cash' | 'house' = all.length ? 'all' : 'house';
    const body = h('div');
    const draw = () => {
      if (mode === 'house') return body.replaceChildren(...houseView(app));
      const kind = mode;
      const hands = mode === 'all' ? all : all.filter((x) => x.mode === mode);
      body.replaceChildren(...(hands.length ? view(app, hands, kind) : [h('p', null, 'No hands of this kind yet.')]));
    };
    root.replaceChildren(h('h1', null, 'Statistics'),
      choice('Show', [{ value: 'all' as const, label: 'All poker' }, { value: 'tournament' as const, label: 'Tournaments' }, { value: 'cash' as const, label: 'Cash' }, { value: 'house' as const, label: 'Casino' }], mode, (m) => {
        mode = m;
        draw();
      }), h('section', null, h('h2', null, 'Your character'), record(characterOf(app, 'you'))), body);
    draw();
  });
  return root;
}

function view(app: App, hands: Hand[], mode: 'all' | 'tournament' | 'cash'): HTMLElement[] {
  const s = summarise(hands);
  const L = leaks(hands);
  const fact = (k: string, v: string, help: string) => h('div', null, h('dt', null, k), h('dd', null, v), h('small', null, help));
  const total = Object.values(s.grades).reduce((a, b) => a + b, 0);
  const charts = (['tournament', 'cash'] as const).filter((m) => mode === 'all' || mode === m).map((m) => ({ m, p: ratingLine(app.sessions, m) })).filter((x) => x.p.length);
  const byGame = new Map<string, Hand[]>();
  for (const x of hands) byGame.set(x.variant, [...(byGame.get(x.variant) ?? []), x]);
  return [
    ...(charts.length ? [h('section', { class: 'charts' }, charts.map((c) => ratingChart(c.p, START_RATING, c.m === 'cash' ? 'Cash rating' : 'Tournament rating')))] : []),
    h('section', null, h('h2', null, 'How well you decide'),
      h('p', { class: 'accuracy' }, h('b', { 'data-testid': 'accuracy' }, `${Math.round(s.accuracy)}%`), ` accuracy over ${total} decisions`),
      h('table', { class: 'lines' }, h('tbody', null, (Object.keys(GRADES) as Grade[]).map((g) => h('tr', null, h('th', { scope: 'row' }, gradeMark(g)),
        h('td', null, h('span', { class: 'track' }, h('span', { style: { width: `${total ? (100 * s.grades[g]!) / total : 0}%` } }))), h('td', { class: 'num' }, String(s.grades[g])))))),
      h('p', { class: 'fine' }, `Mistakes cost you an estimated ${s.evLoss.toFixed(0)} big blinds per 100 hands.`)),
    h('section', null, h('h2', null, 'What to work on'), L.length ? h('ul', { class: 'leaks' }, L.map((l) => h('li', null, h('strong', null, l.title), h('p', null, l.advice)))) : h('p', null, hands.length < 30 ? `Play ${30 - hands.length} more hands to see patterns.` : 'No clear leaks. Try tougher opponents.')),
    h('section', null, h('h2', null, 'How you play'), h('dl', { class: 'facts grid' },
      fact('Hands', String(s.hands), 'played'), fact('Hands entered', pct(s.vpip), 'put chips in by choice'), fact('Raised first round', pct(s.pfr), 'took the lead'),
      fact('Aggression', s.aggression.toFixed(1), 'bets per call'), fact('Showdowns', pct(s.showdown), 'of hands'), fact('Showdowns won', pct(s.wonAtShowdown), 'or split'),
      fact('Win rate', signed(s.winRate), 'big blinds per 100'))),
    h('section', null, h('h2', null, 'By game'), h('div', { class: 'scroll' }, h('table', { class: 'data' }, h('thead', null, h('tr', null, ['Game', 'Hands', 'Accuracy', 'bb/100'].map((t) => h('th', null, t)))),
      h('tbody', null, [...byGame].sort((a, b) => b[1].length - a[1].length).map(([id, xs]) => {
        const g = summarise(xs);
        return h('tr', null, h('th', { scope: 'row' }, VARIANTS[id as VariantId].name), h('td', { class: 'num' }, String(g.hands)), h('td', { class: 'num' }, `${Math.round(g.accuracy)}%`), h('td', { class: 'num' }, signed(g.winRate)));
      }))))),
    h('section', null, h('h2', null, 'Finished games'), app.sessions.filter((x) => (mode === 'all' ? x.mode !== 'house' : x.mode === mode)).length ? h('div', { class: 'scroll' }, h('table', { class: 'data' }, h('thead', null, h('tr', null, ['Game', 'Result', 'Score', 'Rating'].map((t) => h('th', null, t)))),
      h('tbody', null, app.sessions.filter((x) => (mode === 'all' ? x.mode !== 'house' : x.mode === mode)).slice(0, 25).map((x) => h('tr', null, h('th', { scope: 'row' }, h('a', { class: 'link', href: `#/review/${x.id}` }, VARIANTS[x.variant as VariantId].short), h('small', null, hands.some((q) => q.sessionId === x.id && q.detail.replay?.start.manual) ? 'Real table' : DIFFICULTIES[x.level - 1]!.name)),
        h('td', null, x.mode === 'cash' ? `${signed(x.netBb)} bb` : `${ordinal(x.place!)} of ${x.players}`), h('td', { class: 'num' }, String(x.score)), h('td', { class: 'num' }, `${x.ratingAfter} (${x.ratingAfter - x.ratingBefore >= 0 ? '+' : ''}${x.ratingAfter - x.ratingBefore})`)))))) : h('p', null, 'Finish a game to see it here.')),
    h('section', null, h('h2', null, 'Recent hands'), h('ul', { class: 'recent' }, hands.slice(0, 20).map((x) => h('li', null, h('button', { class: 'hand-row', onclick: () => (x.detail.replay ? app.go(`review/${x.sessionId}/${x.detail.no}`) : void sheet('Hand review', handReview(x.detail.decisions, x.detail.hole, x.detail.result))) },
      h('span', null, `${VARIANTS[x.variant as VariantId].short} `, h('small', null, x.detail.hole)), h('span', { class: `num ${x.netBb >= 0 ? 'up' : 'down'}` }, `${signed(x.netBb)} bb`)))))),
  ];
}
