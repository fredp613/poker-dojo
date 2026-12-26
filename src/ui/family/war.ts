import type { Card } from '../../core/cards';
import { stepWar, turning, type WarState } from '../../core/family/war';
import type { CardPut, CardStage } from '../../table/cards3d';
import { h } from '../dom';
import { FamilyTable, type Label, type Scene } from './base';
import { pickAny } from './pick';

export class WarTable extends FamilyTable<WarState> {
  /** Turning cards by itself until told to stop. */
  private fast = false;
  protected turn() {
    return -1;
  }
  protected about(i: number) {
    return { sub: `${this.g.seats[i]!.deck.length} cards`, note: '' };
  }
  private who = (i: number) => (i === 0 ? 'You' : this.name(i));
  protected tell() {
    const g = this.g;
    if (g.phase === 'war') return 'War! Three cards down, one up.';
    if (g.phase === 'take') return g.winner === 0 ? 'You take the cards.' : `${this.name(g.winner)} takes the cards.`;
    return g.battles ? 'Next battle.' : 'Everyone turns over a card. The highest takes them all.';
  }
  protected score() {
    const g = this.g;
    return `You have ${g.seats[0]!.deck.length} cards. ${g.limit ? `Battle ${Math.min(g.limit, g.battles + (g.phase === 'flip' ? 1 : 0))} of ${g.limit}` : `${g.battles} battles, ${g.wars} wars`}`;
  }
  protected ending() {
    const g = this.g;
    if (g.phase !== 'over') return null;
    const mine = g.seats[0]!.deck.length;
    return { won: g.winner === 0, text: g.winner < 0 ? 'A tie! Nobody wins this one.' : g.winner === 0 ? `You win with ${mine} cards!` : `${this.who(g.winner)} wins with ${g.seats[g.winner]!.deck.length} cards.`, places: null };
  }
  protected auto() {
    const g = this.g;
    if (g.phase === 'take') return { ms: this.fast ? 420 : 950, run: () => stepWar(g) };
    if (this.fast && !g.manual) return { ms: g.phase === 'war' ? 700 : 260, run: () => stepWar(g) };
    return null;
  }
  protected buttons() {
    const g = this.g;
    return [h('div', { class: 'acts' }, this.undoBtn(),
      g.manual ? null : h('button', { class: 'btn', 'data-testid': 'fast', onclick: () => {
        this.fast = true;
        void this.loop();
      } }, 'Play it all'),
      h('button', { class: 'btn primary', 'data-testid': 'turn', onclick: () => this.go() }, g.phase === 'war' ? 'Go to war' : g.manual ? 'Enter the cards' : 'Turn a card'))];
  }
  private go() {
    if (this.g.manual) return this.ask();
    this.act(() => stepWar(this.g));
  }
  protected override ask() {
    const g = this.g;
    if (!g.manual || g.phase === 'take') return;
    const who = turning(g);
    const taken: Card[] = g.down.flat().filter((x) => x.up).map((x) => x.card);
    const came: Record<number, Card> = {};
    void (async () => {
      for (const i of who) {
        const c = await pickAny({ title: i === 0 ? 'Your card' : `${this.name(i)}’s card`, note: g.phase === 'war' ? 'Only the card that ends face up.' : undefined, kind: 'full', n: 1, taken: [...taken, ...Object.values(came)] });
        if (!c || this.dead || this.g !== g) return;
        came[i] = c[0]!;
      }
      this.act(() => stepWar(g, came));
    })();
  }
  protected tip() {
    return null;
  }

  protected scene(st: CardStage): Scene {
    const g = this.g;
    const { z } = st.area;
    const cards: CardPut[] = [];
    const labels: Label[] = [];
    const from: Record<string, { x: number; y: number }> = {};
    const home = (i: number) => (i === 0 ? { x: 0, y: z - 0.62 } : st.spot(i));
    g.seats.forEach((s, i) => {
      const at = home(i);
      const big = i === 0 ? 1.15 : 0.85;
      for (let k = 0; k < Math.min(4, Math.ceil(s.deck.length / 7)); k++) cards.push({ key: `p${i}.${k}`, card: -1, up: false, x: at.x + k * 0.02, y: at.y - k * 0.025, z: k, s: big });
      const n = g.down[i]!.length;
      const dir = i === 0 ? -1 : 1;
      g.down[i]!.forEach((d, k) => {
        const key = d.up ? `c${d.card}` : `x${i}.${k}`;
        const row = Math.floor(k / 4);
        cards.push({ key, card: d.up ? d.card : -1, up: d.up, x: at.x * 0.8 + (n > 1 ? (k % 4) * 0.3 - 0.45 : 0) + (k === n - 1 && n > 1 ? 0.12 : 0), y: at.y + dir * (i === 0 ? 1.05 + row * 0.25 : 0.95 + row * 0.25), z: 10 + k, s: i === 0 ? 1.1 : 0.95 });
        from[key] = at;
      });
      if (g.phase === 'take' && i === g.winner) labels.push({ text: 'Highest', x: at.x * 0.8, y: at.y + dir * (i === 0 ? 1.05 : 0.95) + 0.72, cls: 'gold' });
    });
    const w = g.winner >= 0 && (g.phase === 'flip' || g.phase === 'over') ? home(g.winner) : { x: 0, y: -z - 1 };
    const me = home(0);
    return { cards, labels, from, gone: w, deck: me, taps: g.phase === 'flip' || g.phase === 'war' ? [{ id: 'my-deck', label: 'Turn a card', on: { key: '', card: -1, up: false, ...me, s: 1.15 }, run: () => this.go() }] : [] };
  }
}
