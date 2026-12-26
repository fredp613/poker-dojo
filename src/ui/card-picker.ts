import { type Card, cardLabel, makeCard, RANKS, SUIT_GLYPHS, SUIT_NAMES } from '../core/cards';
import { type Variant } from '../core/variants';
import { h, sheet } from './dom';

export interface PickOptions {
  title: string;
  note?: string;
  v: Variant;
  n: number;
  /** Cards that are already somewhere else. */
  taken: Card[];
  start?: Card[];
  /** What closing without choosing is called. */
  skip?: string;
}

/** Every card on one page, one tap each. Finishes by itself on the last card. Null when closed early. */
export function pickCards(o: PickOptions): Promise<Card[] | null> {
  return new Promise((done) => {
    const got = [...(o.start ?? [])];
    let result: Card[] | null = null;
    const slots = h('div', { class: 'picked', 'aria-live': 'polite' });
    const keys = new Map<Card, HTMLButtonElement>();
    const paint = () => {
      slots.replaceChildren(...Array.from({ length: o.n }, (_, i) => {
        const c = got[i];
        return c === undefined ? h('span', { class: `slot-card ${i === got.length ? 'next' : ''}` }, '') : h('button', { class: `slot-card on s${c & 3}`, 'aria-label': `Remove ${cardLabel(c)}`, onclick: () => toggle(c) }, face(c));
      }));
      for (const [c, b] of keys) b.setAttribute('aria-pressed', String(got.includes(c)));
    };
    const toggle = (c: Card) => {
      const i = got.indexOf(c);
      if (i >= 0) got.splice(i, 1);
      else {
        if (got.length === o.n) got.shift();
        got.push(c);
        if (got.length === o.n) {
          result = got;
          paint();
          return s.close();
        }
      }
      paint();
    };
    const low = o.v.deck === 'short' ? 4 : 0;
    const grid = h('div', { class: 'all-cards', 'data-testid': 'deck' }, [3, 2, 1, 0].map((u) => h('div', { class: `suit s${u} ${low ? 'short' : ''}`, role: 'group', 'aria-label': SUIT_NAMES[u] },
      Array.from({ length: 13 - low }, (_, i) => {
        const c = makeCard(12 - i, u);
        const b = h('button', { class: 'deck-card', disabled: o.taken.includes(c), 'aria-label': cardLabel(c), 'data-testid': `pick-${RANKS[12 - i]}${'cdhs'[u]}`, onclick: () => toggle(c) }, face(c));
        keys.set(c, b);
        return b;
      }))));
    const s = sheet(o.title, [o.note ? h('p', { class: 'fine' }, o.note) : null, slots, grid, o.skip ? h('button', { class: 'btn', 'data-testid': 'skip-cards', onclick: () => s.close() }, o.skip) : null], { cls: 'pick-sheet', onClose: () => done(result) });
    paint();
  });
}
const face = (c: Card) => [h('b', null, RANKS[c >> 2] === 'T' ? '10' : RANKS[c >> 2]!), h('i', null, SUIT_GLYPHS[c & 3]!)];
