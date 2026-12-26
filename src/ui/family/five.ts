import { type Card, SUIT_GLYPHS, SUIT_NAMES } from '../../core/cards';
import {
  allBids, type Bid, bidFive, BID_SUITS, buryFive, canBid, dealFive, type FiveState, isJoker, kittySize, legalFive, nameable, nextTrick, NT, playFive, resting, sortFive, takeKitty, trumpOf, value, winning,
} from '../../core/family/five';
import { thinkFive } from '../../core/family/think500';
import type { CardPut, CardStage } from '../../table/cards3d';
import { h, sheet, toast } from '../dom';
import { FamilyTable, type Label, type Scene, type Tap, type Tip } from './base';
import { pickAny, pickSuit, sayCard } from './pick';

const suitText = (u: number) => (u === NT ? 'NT' : SUIT_GLYPHS[u]!);
export const bidText = (b: Bid) => (b.t === 'misere' ? (b.open ? 'Open misère' : 'Misère') : `${b.n} ${suitText(b.suit)}`);
const bidWords = (b: Bid) => (b.t === 'misere' ? (b.open ? 'open misère' : 'misère') : `${b.n} ${b.suit === NT ? 'no trumps' : SUIT_NAMES[b.suit]}`);

export class FiveTable extends FamilyTable<FiveState> {
  private aside = new Set<Card>();
  protected override get extra() {
    return 'jokers' as const;
  }
  protected override get kind() {
    return this.g.quebec ? ('quebec' as const) : ('five' as const);
  }
  protected turn() {
    const p = this.g.phase;
    return p === 'bid' || p === 'kitty' || p === 'play' ? this.g.turn : -1;
  }
  protected about(i: number) {
    const g = this.g;
    const last = [...g.bids].reverse().find((b) => b.seat === i);
    const note = g.phase === 'bid' ? (last ? (last.bid ? bidText(last.bid) : 'Pass') : '') : g.high?.seat === i && g.phase !== 'deal' ? bidText(g.high.bid) : '';
    return { sub: resting(g) === i ? 'Sits out' : g.phase === 'bid' || g.phase === 'deal' ? (i === 2 ? 'Partner' : i === g.dealer ? 'Deals' : 'Opponent') : `${g.seats[i]!.won} ${g.seats[i]!.won === 1 ? 'trick' : 'tricks'}`, note };
  }
  protected tell() {
    const g = this.g;
    const high = g.high ? `${g.high.seat === 0 ? 'You bid' : `${this.name(g.high.seat)} bid`} ${bidWords(g.high.bid)}.` : '';
    switch (g.phase) {
      case 'deal': return 'Ready to deal.';
      case 'bid': return `${high || 'No bids yet.'} ${g.turn === 0 ? 'Your bid.' : `${this.name(g.turn)} to bid.`}`;
      case 'kitty': return g.turn === 0 ? (g.kitty.length ? 'You win the bid. Pick up the kitty.' : `You win the bid. Put ${kittySize(g)} cards aside.`) : `${this.name(g.turn)} wins the bid with ${bidWords(g.high!.bid)}.`;
      case 'trick': return g.turn === 0 ? 'You take the trick.' : `${this.name(g.turn)} takes the trick.`;
      case 'play': return g.turn === 0 ? (g.trick.plays.length ? 'Your turn.' : 'You lead.') : `${this.name(g.turn)} to play.`;
      default: {
        if (!g.high) return 'Everyone passed. Deal again.';
        const side = g.high.seat % 2;
        const made = g.gained[side as 0] > 0;
        return `${side === 0 ? 'Your team' : 'The other team'} ${made ? 'made' : 'missed'} ${bidWords(g.high.bid)}: ${made ? '+' : '−'}${Math.abs(g.gained[side as 0])}.`;
      }
    }
  }
  protected score() {
    const g = this.g;
    const tricks = ['play', 'trick'].includes(g.phase) && g.high ? `. ${bidText(g.high.bid)}: ${g.high.bid.t === 'misere' ? `${g.seats[g.high.seat]!.won} tricks` : `${g.seats[g.high.seat]!.won + g.seats[(g.high.seat + 2) % 4]!.won} of ${g.high.bid.n} tricks`}` : '';
    return `Us ${g.scores[0]}, them ${g.scores[1]}${tricks}`;
  }
  protected ending() {
    const g = this.g;
    return g.phase !== 'over' ? null : { won: g.winner === 0, text: g.winner === 0 ? `Your team wins, ${g.scores[0]} to ${g.scores[1]}!` : `The other team wins, ${g.scores[1]} to ${g.scores[0]}.`, places: { mine: g.winner === 0 ? 1 : 2, others: g.winner === 0 ? [2, 2] : [1, 1] } };
  }

  protected auto() {
    const g = this.g;
    if (g.phase === 'trick') return { ms: 1150, run: () => nextTrick(g) };
    if (g.phase === 'deal' && !g.manual) return { ms: 60, run: () => dealFive(g) };
    if (g.manual) return g.phase === 'kitty' && g.turn !== 0 ? { ms: 900, run: () => buryFive(g, []) } : null;
    if (this.turn() <= 0) return null;
    return { ms: g.phase === 'bid' ? 750 : g.phase === 'kitty' ? 1300 : 620, run: () => {
      const m = thinkFive(g, g.turn, this.saved.level, this.rng).move;
      if (m.t === 'bid') bidFive(g, m.bid);
      else if (m.t === 'bury') buryFive(g, m.cards);
      else playFive(g, m.card, m.suit);
    } };
  }

  protected buttons() {
    const g = this.g;
    const mine = g.turn === 0;
    if (g.phase === 'deal' || g.phase === 'scored') return [h('div', { class: 'acts' }, this.undoBtn(), h('button', { class: 'btn primary', 'data-testid': 'deal', onclick: () => this.deal() }, g.manual ? 'Enter your cards' : 'Next deal'))];
    if (g.phase === 'bid') return [h('div', { class: 'acts' }, mine ? this.hintBtn() : null, this.undoBtn(),
      h('button', { class: 'btn', 'data-testid': 'pass', onclick: () => this.act(() => bidFive(g, null), 'check') }, mine ? 'Pass' : 'They pass'),
      h('button', { class: 'btn primary', 'data-testid': 'bid', onclick: () => this.bidSheet() }, mine ? 'Bid' : 'They bid'))];
    if (g.phase === 'kitty') return [h('div', { class: 'acts' }, g.kitty.length ? null : this.hintBtn(), this.undoBtn(),
      g.kitty.length ? h('button', { class: 'btn primary', 'data-testid': 'kitty', onclick: () => this.kitty() }, 'Enter the kitty')
        : h('button', { class: 'btn primary', 'data-testid': 'bury', disabled: this.aside.size !== kittySize(g), onclick: () => this.act(() => {
          buryFive(g, [...this.aside]);
          this.aside.clear();
        }) }, `Put aside, ${this.aside.size} of ${kittySize(g)}`))];
    return [h('div', { class: 'acts' }, mine ? this.hintBtn() : null, this.undoBtn(), mine ? h('p', { class: 'waiting' }, 'Tap a card to play it') : h('button', { class: 'btn primary', 'data-testid': 'they-played', onclick: () => this.theyPlayed() }, `${this.name(g.turn)} played`))];
  }

  private bidSheet() {
    const g = this.g;
    const btn = (b: Bid) => h('button', { class: `bid ${b.t === 'tricks' ? `s${b.suit}` : 'wide'}`, disabled: !canBid(g, b), 'data-testid': `bid-${b.t === 'misere' ? (b.open ? 'open' : 'misere') : `${b.n}-${b.suit}`}`, 'aria-label': `${bidWords(b)}, ${value(b)}`, onclick: () => {
      s.close();
      this.act(() => bidFive(g, b), 'chips');
    } }, h('b', null, bidText(b)), h('small', null, String(value(b))));
    const s = sheet(g.turn === 0 ? 'Your bid' : `${this.name(g.turn)}’s bid`, h('div', { class: 'bids' },
      [6, 7, 8, 9, 10].map((n) => BID_SUITS.map((suit) => btn({ t: 'tricks', n, suit }))), allBids().filter((b) => b.t === 'misere').map(btn)));
  }
  private deal() {
    const g = this.g;
    this.aside.clear();
    if (!g.manual) return this.act(() => dealFive(g));
    void pickAny({ title: 'Your cards', note: 'Tap the 10 cards you were dealt.', kind: this.kind, n: 10, taken: [] }).then((c) => {
      if (c && !this.dead) this.act(() => dealFive(g, c));
    });
  }
  private kitty() {
    const g = this.g;
    void pickAny({ title: 'The kitty', note: `Tap the ${g.kitty.length} cards you picked up.`, kind: this.kind, n: g.kitty.length, taken: g.seats[0]!.hand }).then((c) => {
      if (c && !this.dead) this.act(() => takeKitty(g, c));
    });
  }
  private theyPlayed() {
    const g = this.g;
    const i = g.turn;
    void (async () => {
      const c = await pickAny({ title: `${this.name(i)} played`, kind: this.kind, n: 1, taken: [...g.seen, ...g.seats[0]!.hand, ...g.buried] });
      if (!c || this.dead) return;
      const names = !g.trick.plays.length && trumpOf(g) === NT && isJoker(c[0]!);
      const suit = names ? await pickSuit('Which suit did they name?', false) : undefined;
      if (suit === null) return;
      this.act(() => playFive(g, c[0]!, suit));
    })();
  }
  protected override ask() {
    const g = this.g;
    if (!g.manual) return;
    if (g.phase === 'deal') this.deal();
    else if (g.phase === 'kitty' && g.turn === 0 && g.kitty.length) this.kitty();
    else if (g.phase === 'play' && g.turn !== 0) this.theyPlayed();
  }
  private tapCard(c: Card) {
    const g = this.g;
    if (g.phase === 'kitty') {
      if (!this.aside.delete(c)) {
        if (this.aside.size >= kittySize(g)) return toast(`Only ${kittySize(g)} cards go aside`);
        this.aside.add(c);
      }
      this.quiet = true;
      return void this.loop();
    }
    const trump = trumpOf(g);
    if (!legalFive(g.seats[0]!.hand, g.trick, trump).includes(c)) return toast('Follow suit if you can');
    if (!g.trick.plays.length && trump === NT && isJoker(c)) return void pickSuit('Name a suit for the joker', false, nameable(g)).then((u) => {
      if (u !== null && !this.dead) this.act(() => playFive(g, c, u));
    });
    this.act(() => playFive(g, c));
  }

  protected tip(): Tip | null {
    const g = this.g;
    if (this.turn() !== 0) return null;
    const a = thinkFive(g, 0, 4, this.rng);
    const m = a.move;
    if (m.t === 'bid') return { text: m.bid ? `Bid ${bidWords(m.bid)}.` : 'Pass.', why: a.why, at: [] };
    if (m.t === 'bury') {
      this.aside = new Set(m.cards);
      this.quiet = true;
      queueMicrotask(() => void this.loop());
      return { text: 'Put these aside.', why: a.why, at: [] };
    }
    return { text: `Play the ${sayCard(m.card)}${m.suit !== undefined ? ` and name ${SUIT_NAMES[m.suit]}` : ''}.`, why: a.why, at: [`card-${m.card}`] };
  }

  protected scene(st: CardStage): Scene {
    const g = this.g;
    const cards: CardPut[] = [];
    const taps: Tap[] = [];
    const labels: Label[] = [];
    const from: Record<string, { x: number; y: number }> = {};
    const { x, z } = st.area;
    const my = -0.1 - z * 0.03;
    const slot = (i: number) => [{ x: 0, y: my + 0.42 }, { x: -Math.min(0.85, x * 0.3), y: my }, { x: 0, y: my - 0.42 }, { x: Math.min(0.85, x * 0.3), y: my }][i]!;
    if (g.phase !== 'deal' && g.phase !== 'scored' && g.phase !== 'over') {
      const trump = g.high && g.phase !== 'bid' ? trumpOf(g) : NT;
      const choosing = g.phase === 'kitty' && g.turn === 0 && !g.kitty.length;
      const mine = g.phase === 'play' && g.turn === 0;
      const ok = new Set(mine ? legalFive(g.seats[0]!.hand, g.trick, trump) : []);
      for (const { put, show } of this.hand(sortFive(g.seats[0]!.hand, trump), st, { up: choosing ? this.aside : new Set() })) {
        cards.push(put);
        if (mine || choosing) taps.push({ id: `card-${put.card}`, label: sayCard(put.card), on: put, show, off: mine && !ok.has(put.card), pressed: choosing ? this.aside.has(put.card) : undefined, run: () => this.tapCard(put.card) });
      }
      const open = g.high?.bid.t === 'misere' && g.high.bid.open && g.last && !g.manual ? g.high.seat : -1;
      for (const s of g.seats.slice(1)) {
        const b = this.backs(s.id, resting(g) === s.id ? 0 : s.hand.length, st);
        cards.push(...(s.id === open ? s.hand.map((c, k) => ({ ...b[k]!, key: `c${c}`, card: c, up: true })) : b));
      }
      if (g.phase === 'bid') for (let k = 0; k < Math.max(g.kitty.length, 0); k++) cards.push({ key: `k${k}`, card: -1, up: false, x: (k - (g.kitty.length - 1) / 2) * 0.24, y: my, z: k, s: 0.8 });
      for (const [k, p] of g.trick.plays.entries()) {
        const at = slot(p.seat);
        cards.push({ key: `c${p.card}`, card: p.card, up: true, ...at, z: 40 + k, s: 1.05 });
        if (p.seat) from[`c${p.card}`] = st.spot(p.seat);
        if (p.suit !== undefined) labels.push({ text: SUIT_GLYPHS[p.suit]!, x: at.x + 0.5, y: at.y, cls: `big s${p.suit}` });
      }
      if (g.phase !== 'bid' && g.high?.bid.t === 'tricks') labels.push({ text: bidText(g.high.bid), x: -x + 0.46, y: my + 0.62, cls: 'trump' });
    }
    const w = g.phase === 'play' && g.last ? winning(g.last, trumpOf(g)) : -1;
    return { cards, taps, labels, from, deck: { x: 0, y: my }, gone: w === 0 ? { x: 0, y: z + 0.6 } : w > 0 ? st.spot(w) : { x: 0, y: my } };
  }
}
