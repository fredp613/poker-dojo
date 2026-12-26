import type { Card } from '../../core/cards';
import { canDraw, canPass, colour, countUp, dealSize, drawShed, faceOf, isWild, passShed, playable, playShed, receive, type ShedState, startShed, thinkShed, topCard, WILD } from '../../core/family/shed';
import { COLOURS } from '../../table/colours';
import type { CardPut, CardStage } from '../../table/cards3d';
import { SUIT_GLYPHS, SUIT_NAMES } from '../../core/cards';
import { h, sheet, toast } from '../dom';
import { numberBox } from '../real-setup';
import { FamilyTable, type Label, type Scene, type Tap, type Tip } from './base';
import { pickAny, pickSuit, sayCard } from './pick';

export class ShedTable extends FamilyTable<ShedState> {
  private did = '';
  /** Where the next new cards in your hand come from. */
  protected override get extra() {
    return this.g.game === 'last' ? ('colours' as const) : undefined;
  }
  protected override get kind() {
    return this.g.game === 'last' ? ('last' as const) : ('full' as const);
  }
  private get last() {
    return this.g.game === 'last';
  }
  private suitName = (u: number) => (this.last ? COLOURS[u]!.name.toLowerCase() : SUIT_NAMES[u]!);
  protected turn() {
    const p = this.g.phase;
    return p === 'play' ? this.g.turn : p === 'owe' ? 0 : -1;
  }
  protected about(i: number) {
    const s = this.g.seats[i]!;
    const n = s.hand.length;
    return { sub: `${n} ${n === 1 ? 'card' : 'cards'}${this.g.target ? `, ${s.score} pts` : ''}`, note: n === 1 && this.g.phase === 'play' ? 'Last card!' : '' };
  }
  protected tell() {
    const g = this.g;
    if (g.phase === 'round') return g.round ? `${g.winner === 0 ? 'You win' : `${this.name(g.winner)} wins`} the round and ${g.points} points.` : 'Ready to deal.';
    if (g.phase === 'count') return `${g.winner === 0 ? 'You are' : `${this.name(g.winner)} is`} out of cards! Count the points left in the other hands.`;
    if (g.phase === 'owe') return `You have to pick up ${g.owe} cards.`;
    const lead = this.did ? `${this.did} ` : '';
    if (g.turn === 0) return `${lead}Your turn. ${playable(g, 0).length ? `Match ${this.suitName(g.suit)}${isWild(g, topCard(g)) ? '' : ` or the ${this.last ? 'sign' : 'number'}`}.` : g.drew && !canDraw(g) ? 'Nothing fits. Pass.' : 'Nothing fits. Draw a card.'}`;
    return `${lead}${this.name(g.turn)} to play.`;
  }
  protected score() {
    const g = this.g;
    const mine = g.seats[0]!;
    return `${g.target ? `You have ${mine.score} of ${g.target} points. ` : ''}${g.stock.length} cards to draw from`;
  }
  protected ending() {
    const g = this.g;
    if (g.phase !== 'over') return null;
    const val = (i: number) => (i === g.winner ? 1e6 : g.target ? g.seats[i]!.score : -g.seats[i]!.hand.length);
    const place = (i: number) => 1 + g.seats.filter((s) => val(s.id) > val(i)).length;
    return { won: g.winner === 0, text: g.winner === 0 ? 'You win!' : `${this.name(g.winner)} wins.`, places: { mine: place(0), others: g.seats.slice(1).map((s) => place(s.id)) } };
  }

  protected auto() {
    const g = this.g;
    if (g.phase === 'round' && !g.manual && !g.round) return { ms: 60, run: () => startShed(g) };
    if (g.manual || g.phase !== 'play' || g.turn === 0) return null;
    return { ms: g.drew ? 420 : 820, run: () => {
      const i = g.turn;
      const m = thinkShed(g, this.saved.level, this.rng).move;
      if (m.t === 'play') this.play(i, m.card, m.suit);
      else if (m.t === 'draw') {
        drawShed(g);
        this.did = `${this.name(i)} drew${g.drew > 1 ? ` ${g.drew} cards` : ''}.`;
      } else {
        passShed(g);
        this.did = `${this.name(i)} passed.`;
      }
    } };
  }
  private play(i: number, c: Card, suit?: number) {
    const g = this.g;
    const before = g.seats.map((s) => s.hand.length);
    playShed(g, c, suit);
    const hit = g.phase === 'owe' ? 0 : g.seats.findIndex((s, k) => k !== i && s.hand.length > before[k]!);
    const more = suit !== undefined && isWild(g, c) ? ` It is ${this.suitName(suit)} now.` : '';
    this.did = `${i === 0 ? 'You played' : `${this.name(i)} played`} the ${sayCard(c, this.last)}.${more}${hit > 0 ? ` ${this.name(hit)} picks up ${g.seats[hit]!.hand.length - before[hit]!}.` : hit === 0 && i !== 0 && g.phase !== 'owe' ? ` You pick up ${g.seats[0]!.hand.length - before[0]!}.` : ''}`;
  }

  protected buttons() {
    const g = this.g;
    if (g.phase === 'round') return [h('div', { class: 'acts' }, this.undoBtn(), h('button', { class: 'btn primary', 'data-testid': 'deal', onclick: () => this.deal() }, g.manual ? 'Enter the deal' : 'Next round'))];
    if (g.phase === 'count') return [h('div', { class: 'acts' }, this.undoBtn(), h('button', { class: 'btn primary', 'data-testid': 'count', onclick: () => this.count() }, 'Enter the points'))];
    if (g.phase === 'owe') return [h('div', { class: 'acts' }, this.undoBtn(), h('button', { class: 'btn primary', 'data-testid': 'pick-up', onclick: () => this.pickUp() }, `Pick up ${g.owe}`))];
    const mine = g.turn === 0;
    return [h('div', { class: 'acts' }, mine ? this.hintBtn() : null, this.undoBtn(),
      h('button', { class: 'btn', 'data-testid': 'pass', disabled: !canPass(g), onclick: () => this.act(() => {
        const i = g.turn;
        passShed(g);
        this.did = i === 0 ? 'You passed.' : `${this.name(i)} passed.`;
      }, 'check') }, 'Pass'),
      h('button', { class: `btn ${mine ? (playable(g, 0).length ? '' : 'primary') : 'call'}`, 'data-testid': 'draw', disabled: !canDraw(g) || (mine && !g.manual && playable(g, 0).length > 0), onclick: () => this.draw() }, mine ? 'Draw' : 'They drew'),
      mine ? null : h('button', { class: 'btn primary', 'data-testid': 'they-played', onclick: () => this.theyPlayed() }, 'They played'))];
  }
  private get taken(): Card[] {
    return [...this.g.pile, ...this.g.seats[0]!.hand].filter((c) => c >= 0);
  }
  private deal() {
    const g = this.g;
    this.did = '';
    if (!g.manual) return this.act(() => startShed(g));
    const n = dealSize(g.game, g.seats.length);
    void (async () => {
      const mine = await pickAny({ title: 'Your cards', note: `Tap the ${n} cards you were dealt.`, kind: this.kind, n, taken: [] });
      if (!mine || this.dead) return;
      const top = await pickAny({ title: 'First card on the pile', note: 'The card that was turned up to start.', kind: this.kind, n: 1, taken: mine });
      if (!top || this.dead) return;
      const suit = isWild(g, top[0]!) ? await pickSuit(this.last ? 'Which colour starts?' : 'Which suit starts?', this.last) : 0;
      this.act(() => {
        startShed(g, mine, top[0]);
        if (suit !== null && isWild(g, top[0]!)) g.suit = suit;
      });
    })();
  }
  private draw() {
    const g = this.g;
    const mine = g.turn === 0;
    if (mine && !g.manual && playable(g, 0).length) return toast('You have a card that fits');
    if (!g.manual || !mine) return this.act(() => {
      drawShed(g);
      this.did = mine ? '' : `${this.name(g.turn)} drew${g.drew > 1 ? ` ${g.drew} cards` : ''}.`;
    });
    void pickAny({ title: 'The card you drew', kind: this.kind, n: 1, taken: this.taken }).then((c) => {
      if (c && !this.dead) this.act(() => {
        drawShed(g, c[0]);
        this.did = '';
      });
    });
  }
  private pickUp() {
    const g = this.g;
    void pickAny({ title: 'The cards you picked up', kind: this.kind, n: g.owe, taken: this.taken }).then((c) => {
      if (c && !this.dead) this.act(() => receive(g, c));
    });
  }
  private theyPlayed() {
    const g = this.g;
    const i = g.turn;
    void (async () => {
      const c = await pickAny({ title: `${this.name(i)} played`, kind: this.kind, n: 1, taken: this.taken });
      if (!c || this.dead) return;
      const suit = isWild(g, c[0]!) && g.seats[i]!.hand.length > 1 ? await pickSuit(this.last ? 'Which colour did they name?' : 'Which suit did they name?', this.last) : 0;
      if (suit === null) return;
      this.act(() => this.play(i, c[0]!, isWild(g, c[0]!) ? suit : undefined));
    })();
  }
  private count() {
    let n = 0;
    const s = sheet('Points left', h('div', { class: 'player-parts' }, h('p', null, this.last ? 'Add up the cards the others still hold: 50 for a wild card, 20 for an action card, and the number on the rest.' : 'Add up the cards the others still hold: 50 for an eight, 10 for a face card, 1 for an ace, and the number on the rest.'),
      numberBox('Points', 0, (x) => (n = x), { cash: false, id: 'points' }), h('button', { class: 'btn primary', 'data-testid': 'points-go', onclick: () => {
        s.close();
        this.act(() => countUp(this.g, n));
      } }, 'Save')));
  }
  protected override ask() {
    const g = this.g;
    if (!g.manual) return;
    if (g.phase === 'round' && !g.round) this.deal();
    if (g.phase === 'owe') this.pickUp();
  }
  private tapCard(c: Card) {
    const g = this.g;
    if (!playable(g, 0).includes(c)) return toast(faceOf(c) === WILD + 1 && this.last ? 'Only when you have nothing in the right colour' : 'That card does not match');
    if (!isWild(g, c) || g.seats[0]!.hand.length === 1) return this.act(() => this.play(0, c, isWild(g, c) ? 0 : undefined));
    void pickSuit(this.last ? 'Choose a colour' : 'Choose a suit', this.last).then((u) => {
      if (u !== null && !this.dead) this.act(() => this.play(0, c, u));
    });
  }

  protected tip(): Tip | null {
    const g = this.g;
    if (g.phase !== 'play' || g.turn !== 0) return null;
    const a = thinkShed(g, 3, this.rng);
    if (a.move.t !== 'play') return { text: `${a.label}.`, why: a.why, at: ['stock'] };
    return { text: `Play the ${sayCard(a.move.card, this.last)}${a.move.suit !== undefined && g.seats[0]!.hand.length > 1 ? ` and name ${this.suitName(a.move.suit)}` : ''}.`, why: a.why, at: [`card-${a.move.card}`] };
  }

  protected scene(st: CardStage): Scene {
    const g = this.g;
    const cards: CardPut[] = [];
    const labels: Label[] = [];
    const taps: Tap[] = [];
    const from: Record<string, { x: number; y: number }> = {};
    const { z } = st.area;
    const my = -z * 0.02 - 0.12;
    const stock = { x: -0.62, y: my };
    const pile = { x: 0.42, y: my };
    if (g.round && g.phase !== 'round') {
      for (let k = 0; k < Math.min(4, Math.ceil(g.stock.length / 12)); k++) cards.push({ key: `s${k}`, card: -1, up: false, x: stock.x + k * 0.015, y: stock.y - k * 0.02, z: k, s: 1 });
      g.pile.slice(-4).forEach((c, k, all) => {
        const no = g.pile.length - all.length + k;
        cards.push({ key: `c${c}`, card: c, up: true, x: pile.x + (((no * 37) % 11) - 5) * 0.012, y: pile.y + (((no * 53) % 9) - 4) * 0.012, z: 6 + k, s: 1.08, rot: (((no * 29) % 13) - 6) * 0.025 });
        if (this.lastBy > 0 && k === all.length - 1) from[`c${c}`] = st.spot(this.lastBy);
      });
      if (isWild(g, topCard(g))) labels.push({ text: this.last ? COLOURS[g.suit]!.name : SUIT_GLYPHS[g.suit]!, x: pile.x + 0.62, y: pile.y, cls: this.last ? `k${g.suit}` : `big s${g.suit}` });
      if (g.seats.length > 2) labels.push({ text: g.dir > 0 ? '↻' : '↺', x: -0.1, y: my - 0.62, cls: 'big faint' });
      const ok = new Set(g.phase === 'play' && g.turn === 0 ? playable(g, 0) : []);
      const mine = [...g.seats[0]!.hand].sort((a, b) => Number(isWild(g, a)) - Number(isWild(g, b)) || colour(a) - colour(b) || faceOf(a) - faceOf(b));
      for (const { put, show } of this.hand(mine, st, { up: ok })) {
        cards.push(put);
        if (g.phase === 'play' && g.turn === 0) taps.push({ id: `card-${put.card}`, label: sayCard(put.card, this.last), on: put, show, off: !ok.has(put.card), run: () => this.tapCard(put.card) });
      }
      for (const s of g.seats.slice(1)) cards.push(...this.backs(s.id, s.hand.length, st));
      if (g.phase === 'play' && g.turn === 0 && canDraw(g)) taps.push({ id: 'stock', label: 'Draw a card', on: { key: '', card: -1, up: false, ...stock, s: 1 }, run: () => this.draw() });
    }
    return { cards, taps, labels, from, deck: stock, gone: g.phase === 'round' || g.phase === 'over' ? stock : pile };
  }
  /** Who put down the top card, so it flies in from the right place. */
  private get lastBy() {
    const g = this.g;
    const m = g.seats.findIndex((s) => s.id > 0 && this.did.startsWith(`${s.name} played`));
    return m;
  }
}
