import type { App } from '../app/app';
import type { Analysis } from '../core/ai/analysis';
import { coachById, dress, hint } from '../core/coaches';
import type { Action } from '../core/engine';
import type { VariantId } from '../core/variants';
import { face, h, sheet } from './dom';

const pct = (x: number) => `${Math.round(x * 100)}%`;

export interface HintContext {
  variant: VariantId;
  bb: number;
  turn: number;
  fmt(n: number): string;
  /** Said first, when the advice is about something that has not happened yet. */
  note?: string;
  /** Left out when looking back at a finished hand. */
  play?(a: Action): void;
}

/** The coach's full argument: the pick, the reasons, a bolder option when there is one, then the numbers. */
export function hintSheet(app: App, analysis: Promise<Analysis>, x: HintContext) {
  const coach = coachById(app.profile.coachId);
  const first = coach.name.split(' ')[0]!;
  const body = h('div', { class: 'hint' }, h('p', { class: 'waiting' }, `${first} is thinking it over`));
  const s = sheet(coach.name, body, { cls: 'hint-sheet' });
  const go = (a: Action) => {
    s.close();
    x.play!(a);
  };
  void analysis.then((a) => {
    const t = hint(coach, a, x.variant, x.turn, x.bb, x.fmt);
    const top = Math.max(...t.lines.map((l) => l.ev));
    const low = Math.min(...t.lines.map((l) => l.ev));
    const alt = t.alternative;
    body.replaceChildren(
      x.note ? h('p', { class: 'fine', 'data-testid': 'plan-note' }, x.note) : '',
      h('div', { class: 'hint-top' }, face(coach.id, '', 'face big'), h('div', null, h('p', { class: 'quote' }, t.opener), h('p', { class: 'advice', 'data-testid': 'advice' }, t.advice))),
      h('p', { class: 'short' }, t.short),
      x.play ? h('button', { class: 'btn primary', 'data-testid': 'do-it', onclick: () => go(a.lines[a.best]!.action) }, t.advice) : '',
      h('dl', { class: 'reasons', 'data-testid': 'reasons' }, t.reasons.map((r) => h('div', null, h('dt', null, r.title), h('dd', null, r.text)))),
      alt ? h('section', { class: 'bolder', 'data-testid': 'alternative' }, h('h3', null, `Riskier, still reasonable: ${alt.title}`), h('p', null, alt.text),
        x.play ? h('button', { class: 'btn', 'data-testid': 'do-alternative', onclick: () => go(alt.line.action) }, alt.title) : null) : '',
      t.showEv && t.lines.length > 1 ? h('table', { class: 'lines' },
        h('thead', null, h('tr', null, h('th', null, 'Play'), h('th', null, 'Worth'), t.showMix && a.kind === 'bet' ? h('th', null, 'How often') : null)),
        h('tbody', null, t.lines.map((l) => h('tr', { class: l.ev === top ? 'top' : '' }, h('th', { scope: 'row' }, dress(l.label, x.fmt)),
          h('td', null, h('span', { class: 'track' }, h('span', { style: { width: `${top === low ? 100 : Math.max(3, ((l.ev - low) / (top - low)) * 100)}%` } })), h('span', { class: 'num' }, `${l.ev >= 0 ? '+' : ''}${(l.ev / x.bb).toFixed(1)} bb`)),
          t.showMix && a.kind === 'bet' ? h('td', { class: 'num' }, pct(l.freq)) : null)))) : '',
      h('p', { class: 'fine' }, 'Estimates from a solver that works out this betting round and approximates later ones.'),
      h('div', { class: 'row end' }, h('button', { class: 'btn', onclick: () => s.close() }, x.play ? 'Back to the hand' : 'Close')));
  }, () => body.replaceChildren(h('p', null, 'This spot could not be worked out. Play on and ask again next time.')));
}
