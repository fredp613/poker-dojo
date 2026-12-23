import { type Grade, GRADES } from '../core/ai/analysis';
import type { DecisionRecord } from '../db/schema';
import { h } from './dom';
import { miniCard } from './table-screen';

const MARK: Record<string, string> = { best: '★', good: '✓', inaccuracy: '?!', mistake: '?', blunder: '??' };

export const gradeMark = (g: string) => h('span', { class: `grade ${g}`, 'data-testid': 'grade' }, h('b', { 'aria-hidden': 'true' }, MARK[g] ?? ''), ` ${GRADES[g as Grade]?.label ?? g}`);

export function handReview(ds: DecisionRecord[], hole: string, result: string) {
  return h('div', { class: 'review' },
    h('p', { class: 'cards-inline' }, hole.split(' ').filter(Boolean).map(miniCard)), h('p', null, result),
    h('ol', null, ds.map((d) => h('li', null,
      h('div', { class: 'review-head' }, h('strong', null, d.street), gradeMark(d.grade)),
      d.board ? h('p', { class: 'cards-inline small' }, d.board.split(' ').map(miniCard)) : null,
      h('p', null, `You chose: ${d.did}. `, d.did === d.best || d.grade === 'best' ? '' : `Better: ${d.best}. `, `You held about ${Math.round(d.equity * 100)}% of the pot.`),
      d.lossBb > 0.05 && d.grade !== 'best' ? h('p', { class: 'fine' }, `Estimated cost: ${d.lossBb.toFixed(1)} big blinds.`) : null))));
}
