import type { Card } from '../../core/cards';
import { allowed, finishStep, fitsCol, hintPatience, low, movePatience, movesPatience, nameCards, needed, type PatienceState, type PMove, seenPatience, solved, type Spot } from '../../core/family/patience';
import type { CardPut, CardStage } from '../../table/cards3d';
import { h, toast } from '../dom';
import { FamilyTable, type Label, type Scene, type Tap, type Tip } from './base';
import { pickAny, sayCard } from './pick';

const topOf = (u: number, n: number) => ((n - 1 + 12) % 13) * 4 + u;

export class PatienceTable extends FamilyTable<PatienceState> {
  private finishing = false;
  protected override get flat() {
    return true;
  }
  protected turn() {
    return -1;
  }
  protected about() {
    return { sub: '', note: '' };
  }
  protected override get subtitle() {
    return `${this.g.draw === 3 ? 'Turn three' : 'Turn one'}${this.g.manual ? ', real cards' : ''}`;
  }
  protected tell() {
    const g = this.g;
    if (g.phase === 'won') return 'You did it!';
    if (g.phase === 'need') return needed(g) > 1 ? 'Which cards did you turn over?' : 'Which card did you turn over?';
    return `${g.found.reduce((a, b) => a + b, 0)} of 52 cards up`;
  }
  protected score() {
    return `${this.g.moves} ${this.g.moves === 1 ? 'move' : 'moves'}. ${this.g.stock.length} in the stock`;
  }
  protected ending() {
    return this.g.phase === 'won' ? { won: true, text: `Solved in ${this.g.moves} moves!`, places: null } : null;
  }
  protected auto() {
    if (!this.finishing) return null;
    const m = finishStep(this.g);
    if (!m) {
      this.finishing = false;
      return null;
    }
    return { ms: 90, run: () => movePatience(this.g, m) };
  }
  protected buttons() {
    const g = this.g;
    return [h('div', { class: 'acts' }, this.hintBtn(), this.undoBtn(),
      g.phase === 'need' ? h('button', { class: 'btn primary', 'data-testid': 'name-cards', onclick: () => void this.ask() }, 'Enter the cards')
        : solved(g) ? h('button', { class: 'btn primary', 'data-testid': 'finish', onclick: () => {
          this.finishing = true;
          void this.loop();
        } }, 'Finish it')
          : h('button', { class: 'btn primary', 'data-testid': 'draw', disabled: !allowed(g, { t: 'draw' }), onclick: () => this.go({ t: 'draw' }) }, g.stock.length || !g.waste.length ? 'Turn cards' : 'Start the stock again'))];
  }
  private go(m: PMove) {
    this.act(() => movePatience(this.g, m), m.t === 'move' && m.to[0] === 'f' ? 'chips' : 'deal');
  }
  protected override ask() {
    const g = this.g;
    const n = needed(g);
    if (!n) return;
    void pickAny({ title: n > 1 ? 'The cards you turned' : 'The card you turned', note: n > 1 ? 'In the order you turned them. The last one is on top.' : undefined, kind: 'full', n, taken: seenPatience(g) }).then((cards) => {
      if (cards && !this.dead && this.g.need) this.act(() => nameCards(this.g, cards));
    });
  }

  /** Where this card can go: up first, then onto a column, and only as far as it helps. */
  private send(from: Spot, n: number) {
    const ms = movesPatience(this.g).filter((m) => m.t === 'move' && m.from === from && m.n === n) as Extract<PMove, { t: 'move' }>[];
    const col = from[0] === 'c' ? this.g.cols[Number(from.slice(1))]! : null;
    const useful = ms.filter((m) => !(col && !col.down.length && col.up.length === n && low(col.up[0]!) === 12 && m.to[0] === 'c'));
    const best = useful.find((m) => m.to[0] === 'f') ?? useful.find((m) => this.g.cols[Number(m.to.slice(1))]!.up.length > 0) ?? useful[0];
    if (best) this.go(best);
    else toast('That card has nowhere to go yet');
  }
  private back(u: number) {
    const c = topOf(u, this.g.found[u]!);
    const i = this.g.cols.findIndex((x) => fitsCol(c, x));
    if (i < 0) return toast('That card has nowhere to go yet');
    this.go({ t: 'move', from: `f${u}`, n: 1, to: `c${i}` });
  }

  protected scene(st: CardStage): Scene {
    const g = this.g;
    const { x: hx, z: hz } = st.area;
    const wide = hx > 3;
    const gap = Math.min((2 * hx - 0.14) / 7, 0.98);
    const s = Math.min((gap * 0.95) / 0.62, wide ? 0.92 : 1.2);
    const H = 0.62 * 1.4 * s;
    const X = (i: number) => (i - 3) * gap;
    const top = -hz + H / 2 + 0.1;
    const y0 = top + H + 0.14;
    const cards: CardPut[] = [];
    const taps: Tap[] = [];
    const labels: Label[] = [];
    const from: Record<string, { x: number; y: number }> = {};
    const key = (c: Card, alt: string) => (c >= 0 ? `c${c}` : alt);
    // Stock on the left, then the turned cards, then the four piles.
    const stock = { x: X(0), y: top };
    for (let i = 0; i < Math.min(3, g.stock.length); i++) cards.push({ key: `s${i}`, card: -1, up: false, x: stock.x + i * 0.012, y: stock.y - i * 0.012, z: i, s });
    if (g.stock.length + g.waste.length) taps.push({ id: 'stock', label: g.stock.length ? `Stock, ${g.stock.length} cards` : 'Go through the stock again', on: { key: '', card: -1, up: false, ...stock, s }, off: g.phase !== 'play', run: () => this.go({ t: 'draw' }) });
    if (!g.stock.length && g.waste.length) labels.push({ text: '↻', ...stock, cls: 'big' });
    const shown = g.waste.slice(-(g.draw === 3 ? 3 : 1));
    if (g.waste.length > shown.length) cards.push({ key: `c${g.waste[g.waste.length - shown.length - 1]!}`, card: g.waste[g.waste.length - shown.length - 1]!, up: true, x: X(1), y: top, z: 3, s });
    shown.forEach((c, i) => {
      cards.push({ key: key(c, `w${g.waste.length - shown.length + i}`), card: c, up: c >= 0, x: X(1) + i * gap * 0.34, y: top, z: 5 + i, s });
      from[`c${c}`] ??= stock;
    });
    const w = g.waste.at(-1);
    if (w !== undefined && w >= 0) taps.push({ id: 'waste', label: sayCard(w), on: cards.at(-1)!, run: () => this.send('w', 1) });
    g.found.forEach((n, u) => {
      const at = { x: X(3 + [1, 2, 0, 3].indexOf(u)), y: top };
      if (n > 1) cards.push({ key: `c${topOf(u, n - 1)}`, card: topOf(u, n - 1), up: true, ...at, z: 1, s });
      if (n) {
        cards.push({ key: `c${topOf(u, n)}`, card: topOf(u, n), up: true, ...at, z: 2, s });
        taps.push({ id: `pile-${u}`, label: `${sayCard(topOf(u, n))}, on its pile`, on: cards.at(-1)!, run: () => this.back(u) });
      } else labels.push({ text: '♣♦♥♠'[u]!, ...at, cls: 'big' });
    });
    // Columns squeeze up when they grow long.
    const room = hz - y0 - H / 2 + 0.02;
    g.cols.forEach((col, i) => {
      const want = col.down.length * 0.17 * s + Math.max(0, col.up.length - 1) * 0.31 * s;
      const k = Math.min(1, room / Math.max(0.01, want));
      let y = y0;
      col.down.forEach((_, j) => {
        cards.push({ key: `d${i}.${j}`, card: -1, up: false, x: X(i), y, z: j, s });
        y += 0.17 * s * k;
      });
      col.up.forEach((c, j) => {
        const at = { x: X(i), y };
        cards.push({ key: key(c, `u${i}`), card: c, up: c >= 0, ...at, z: 8 + j, s });
        from[`c${c}`] ??= at;
        const step = 0.31 * s * k;
        if (c >= 0) taps.push({ id: `col-${i}-${j}`, label: sayCard(c), on: cards.at(-1)!, show: [1, j === col.up.length - 1 ? 1 : step / H], run: () => this.send(`c${i}`, col.up.length - j) });
        y += step;
      });
    });
    return { cards, taps, labels, from, deck: stock, gone: stock };
  }

  protected tip(): Tip | null {
    const g = this.g;
    if (solved(g)) return { text: 'Finish it.', why: 'Every card is face up. The rest plays itself.', at: ['finish'] };
    const a = hintPatience(g);
    if (!a) return null;
    const m = a.move;
    if (m.t === 'draw') return { text: `${a.label}.`, why: a.why, at: ['stock'] };
    const col = m.from[0] === 'c' ? Number(m.from.slice(1)) : -1;
    const c = col >= 0 ? g.cols[col]!.up.at(-m.n)! : g.waste.at(-1)!;
    const to = m.to[0] === 'f' ? 'up to its pile' : g.cols[Number(m.to.slice(1))]!.up.length ? `onto the ${sayCard(g.cols[Number(m.to.slice(1))]!.up.at(-1)!)}` : 'to the empty column';
    return { text: `Move the ${sayCard(c)} ${to}.`, why: a.why, at: [col >= 0 ? `col-${col}-${g.cols[col]!.up.length - m.n}` : 'waste'] };
  }
}
