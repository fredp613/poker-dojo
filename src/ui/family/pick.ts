import { type Card, cardLabel, RANKS, SUIT_GLYPHS, SUIT_NAMES } from '../../core/cards';
import { fiveDeck } from '../../core/family/five';
import { faceOf, shedDeck } from '../../core/family/shed';
import { COLOURS, MARKS, SHAPES } from '../../table/colours';
import { h, sheet, svg } from '../dom';

export type DeckKind = 'full' | 'five' | 'quebec' | 'last';
const SIGNS: Record<string, string> = { skip: 'skip', turn: 'turnaround', '+2': 'draw two' };

/** A card in words, for any of the decks. */
export function sayCard(c: Card, last = false): string {
  const f = faceOf(c);
  if (last) return f === 52 ? 'wild card' : f === 53 ? 'wild draw four' : `${COLOURS[f & 3]!.name.toLowerCase()} ${SIGNS[MARKS[f >> 2]!] ?? MARKS[f >> 2]}`;
  return f === 52 ? 'red joker' : f === 53 ? 'black joker' : cardLabel(f);
}
export const shapeMark = (u: number) => svg(`<svg viewBox="0 0 100 100" aria-hidden="true"><path d="${SHAPES[u]}" fill="currentColor"/></svg>`, 'shape');
/** A small card face made of text, for pickers and lists. */
export function smallFace(c: Card, last = false): Node[] {
  const f = faceOf(c);
  if (last) return f >= 52 ? [h('b', null, f === 53 ? '+4' : '★')] : [h('b', null, { skip: '⊘', turn: '⇄' }[MARKS[f >> 2]!] ?? MARKS[f >> 2]!), shapeMark(f & 3)];
  if (f >= 52) return [h('b', null, f === 53 ? '★★' : '★')];
  return [h('b', null, RANKS[f >> 2] === 'T' ? '10' : RANKS[f >> 2]!), h('i', null, SUIT_GLYPHS[f & 3]!)];
}
export const tone = (c: Card, last = false) => (last ? (faceOf(c) >= 52 ? 'wild' : `k${c & 3}`) : c === 53 ? 's0' : c === 52 ? 's1' : `s${c & 3}`);

/** Tap the real cards you see. Finishes on the last one. Null when closed early. */
export function pickAny(o: { title: string; note?: string; kind: DeckKind; n: number; taken: Card[]; skip?: string }): Promise<Card[] | null> {
  const last = o.kind === 'last';
  const all = last ? shedDeck('last') : o.kind === 'full' ? Array.from({ length: 52 }, (_, i) => i) : fiveDeck(o.kind === 'quebec');
  const free = all.filter((c) => !o.taken.includes(c));
  const faces = [...new Set(all.map(faceOf))];
  return new Promise((done) => {
    const got: Card[] = [];
    let result: Card[] | null = null;
    const slots = h('div', { class: 'picked', 'aria-live': 'polite' });
    const keys = new Map<number, HTMLButtonElement>();
    const paint = () => {
      slots.replaceChildren(...Array.from({ length: o.n }, (_, i) => {
        const c = got[i];
        return c === undefined ? h('span', { class: `slot-card ${i === got.length ? 'next' : ''}` }, '') : h('button', { class: `slot-card on ${tone(c, last)}`, 'aria-label': `Remove ${sayCard(c, last)}`, onclick: () => {
          got.splice(got.indexOf(c), 1);
          paint();
        } }, smallFace(c, last));
      }));
      for (const [f, b] of keys) {
        b.disabled = !free.some((c) => faceOf(c) === f && !got.includes(c));
        b.setAttribute('aria-pressed', String(got.some((c) => faceOf(c) === f)));
      }
    };
    const tap = (f: number) => {
      const c = free.find((x) => faceOf(x) === f && !got.includes(x));
      if (c === undefined || got.length >= o.n) return;
      got.push(c);
      paint();
      if (got.length === o.n) {
        result = got;
        s.close();
      }
    };
    const key = (f: number) => {
      const b = h('button', { class: `deck-card ${tone(f, last)}`, 'aria-label': sayCard(f, last), 'data-testid': `any-${f}`, onclick: () => tap(f) }, smallFace(f, last));
      keys.set(f, b);
      return b;
    };
    const plain = faces.filter((f) => f < 52);
    const grid = h('div', { class: 'all-cards', 'data-testid': 'deck' }, [3, 2, 1, 0].map((u) => h('div', { class: `suit s${u} ${last ? 'colours' : ''}`, role: 'group', 'aria-label': last ? COLOURS[u]!.name : SUIT_NAMES[u] }, plain.filter((f) => (f & 3) === u).sort((a, b) => (last ? a - b : b - a)).map(key))),
      faces.some((f) => f >= 52) ? h('div', { class: 'suit' }, faces.filter((f) => f >= 52).map(key)) : null);
    const s = sheet(o.title, [o.note ? h('p', { class: 'fine' }, o.note) : null, slots, grid, o.skip ? h('button', { class: 'btn', 'data-testid': 'skip-cards', onclick: () => s.close() }, o.skip) : null], { cls: 'pick-sheet', onClose: () => done(result) });
    paint();
  });
}

export function pickSuit(title: string, last: boolean, only = [0, 1, 2, 3]): Promise<number | null> {
  return new Promise((done) => {
    let got: number | null = null;
    const s = sheet(title, h('div', { class: 'suit-pick' }, (last ? [0, 1, 2, 3] : [3, 2, 1, 0]).filter((u) => only.includes(u)).map((u) => h('button', { class: `suit-btn ${last ? `k${u}` : `s${u}`}`, 'data-testid': `suit-${u}`, onclick: () => {
      got = u;
      s.close();
    } }, last ? shapeMark(u) : h('i', null, SUIT_GLYPHS[u]!), h('span', null, last ? COLOURS[u]!.name : SUIT_NAMES[u]![0]!.toUpperCase() + SUIT_NAMES[u]!.slice(1))))), { onClose: () => done(got) });
  });
}
