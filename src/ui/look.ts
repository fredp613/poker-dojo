import type { App } from '../app/app';
import { DESIGNS, designById, type ViewId, VIEWS, viewById } from '../table/looks';
import { h, sheet, svg, toast } from './dom';
import type { Look } from './stage';

/** A tiny side-on sketch: how high the camera is, and whether you see people. */
function sketch(id: ViewId) {
  const v = viewById(id);
  const ry = 5 + 13 * Math.sin(v.angle[0]);
  const head = v.people ? [14, 28, 42].map((x) => `<circle cx="${x}" cy="${26 - ry - 1 - v.people * 2}" r="${v.people * 4}" fill="#e9b088"/><path d="M${x - v.people * 5.5} ${27 - ry + v.people * 7}a${v.people * 5.5} ${v.people * 7} 0 0 1 ${v.people * 11} 0z" fill="#8cc7f0"/>`).join('') : '';
  return svg(`<svg viewBox="0 0 56 44" aria-hidden="true">${head}<ellipse cx="28" cy="27" rx="25" ry="${ry * 0.86}" fill="#6d3f30"/><ellipse cx="28" cy="26" rx="21.5" ry="${ry * 0.7}" fill="#2b8a7f"/></svg>`, 'sketch');
}

export function viewChoices(value: ViewId, pick: (v: ViewId) => void) {
  return h('fieldset', { class: 'levels views' }, h('legend', null, 'View'), VIEWS.map((v) => h('label', { class: 'level', 'data-testid': `view-${v.id}` },
    h('input', { type: 'radio', name: 'table-view', checked: v.id === value, onchange: () => pick(v.id) }), sketch(v.id), h('span', { class: 'level-text' }, h('strong', null, v.name), h('small', null, v.blurb)))));
}

export function designChoices(value: string, pick: (d: Look['design']) => void) {
  return h('fieldset', { class: 'levels designs' }, h('legend', null, 'Table design'), DESIGNS.map((d) => h('label', { class: 'design', 'data-testid': `design-${d.id}` },
    h('input', { type: 'radio', name: 'table-design', checked: d.id === value, onchange: () => pick(d.id) }),
    h('span', { class: 'swatch', style: { background: `radial-gradient(ellipse at 50% 40%, ${d.felt[0]}, ${d.felt[2]})`, 'border-color': d.rail, 'outline-color': d.line } }), h('span', null, d.name))));
}

/** Try looks on the live table, then keep one as the default if you like it. */
export function lookSheet(app: App, look: Look, change: () => void) {
  const same = () => look.view === app.settings.view && look.design === app.settings.design;
  const keep = h('button', { class: 'btn primary', 'data-testid': 'keep-look', onclick: () => {
    app.set('view', look.view);
    app.set('design', look.design);
    paint();
    toast('Saved as your default table');
  } });
  const paint = () => {
    keep.disabled = same();
    keep.textContent = same() ? 'This is your default' : 'Set as my default';
  };
  paint();
  const did = () => {
    paint();
    change();
  };
  sheet('Table look', [
    h('p', { class: 'fine' }, 'Changes show on the table straight away and last for this game. Set them as your default to keep them.'),
    viewChoices(look.view, (v) => ((look.view = v), did())), designChoices(look.design, (d) => ((look.design = d), did())), keep,
  ], { cls: 'look-sheet' });
}

export const roomStyle = (el: HTMLElement, design: string) => {
  const r = designById(design).room;
  el.style.setProperty('--room', `radial-gradient(ellipse at 50% 30%, ${r[0]}, ${r[1]} 55%, ${r[2]})`);
};
