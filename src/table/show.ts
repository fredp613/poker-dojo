import type { GameEvent, GameState } from '../core/engine';
import { variantOf } from '../core/engine';
import { type CardSpot, mix, type Pose, type Stage, type Thing } from './pose';

const ease = (t: number) => 1 - (1 - t) ** 3;

interface CardThing {
  t: Thing;
  p: Pose;
  spot: CardSpot;
  card: number;
}
interface ChipThing {
  t: Thing;
  p: Pose;
  amount: number;
}

export interface ShowHooks {
  /** Called as each event starts, so labels, sounds and stacks stay in step with the table. */
  on(e: GameEvent): void;
  layout(): void;
}

/**
 * Turns engine events into movement. It knows nothing about pixels or polygons: it moves
 * poses, and the stage draws them.
 */
export class Show {
  private cards = new Map<string, CardThing>();
  private bets = new Map<number, ChipThing>();
  private pot: ChipThing | null = null;
  private dealer: { t: Thing; p: Pose } | null = null;
  private anims = new Set<(now: number) => boolean>();
  private raf = 0;
  /** Every card face up, for reviewing a finished hand. */
  open = false;
  /** 1 = normal; 0 = no animation. */
  speed = 1;
  private dead = false;
  private playing = false;
  private stale = false;

  constructor(public stage: Stage, private g: () => GameState, private hooks: ShowHooks) {}

  /** Seats are rotated so the player is always at the bottom. */
  spot(seat: number): number {
    const g = this.g();
    return (seat - g.hero + g.seats.length) % g.seats.length;
  }

  private tween(ms: number, step: (t: number) => void, delay = 0): Promise<void> {
    if (this.speed === 0 || this.dead) {
      step(1);
      this.kick();
      return Promise.resolve();
    }
    const dur = ms * this.speed;
    const wait = delay * this.speed;
    return new Promise((done) => {
      const start = performance.now();
      this.anims.add((now) => {
        if (this.dead) {
          done();
          return true;
        }
        const t = Math.min(1, (now - start - wait) / dur);
        if (t < 0) return false;
        step(ease(t));
        if (t === 1) done();
        return t === 1;
      });
      this.kick();
    });
  }
  private kick() {
    if (this.raf || this.dead) return;
    this.raf = requestAnimationFrame((now) => {
      this.raf = 0;
      if (this.dead) return;
      for (const a of [...this.anims]) if (a(now)) this.anims.delete(a);
      this.stage.render();
      if (this.anims.size) this.kick();
    });
  }
  private wait(ms: number) {
    return this.speed === 0 ? Promise.resolve() : new Promise<void>((r) => setTimeout(r, ms * this.speed));
  }

  private move(c: { t: Thing; p: Pose }, to: Pose, ms: number, arc = 0, delay = 0) {
    const from = c.p;
    return this.tween(ms, (t) => {
      const p = mix(from, to, t);
      p.z += Math.sin(Math.PI * t) * arc;
      c.t.place(p);
      if (t === 1) c.p = to;
    }, delay);
  }

  /** Your cards lie face down until you lift them. */
  covered = false;
  /** How far they are lifted, 0–1. */
  private lift = 0;

  private at(c: CardSpot): Pose {
    const p = this.stage.layout.card(c);
    if (!c.hero || !this.covered || this.open) return p;
    // Tipped back towards you: the further you pull, the more of the face you see.
    return { ...p, flip: Math.min(1, this.lift * 1.25) * 0.93, z: p.z + this.lift * p.s * 0.14, rot: p.rot * (1 - this.lift * 0.5) };
  }
  /** Lift or drop your cards. Follows a finger, so it moves at once unless `ms` says otherwise. */
  peek(lift: number, ms = 0) {
    this.lift = lift;
    const g = this.g();
    for (const [k, c] of this.cards) {
      if (Number(k.split('.')[0]) !== g.hero || !k.includes('.') || k.startsWith('b')) continue;
      if (ms) void this.move(c, this.at(c.spot), ms);
      else {
        c.p = this.at(c.spot);
        c.t.place(c.p);
      }
    }
    this.kick();
  }
  cover(on: boolean) {
    if (this.covered === on) return;
    this.covered = on;
    this.peek(0, 260);
  }

  private spotFor(seat: number, index: number, shown = false): CardSpot {
    const g = this.g();
    const s = g.seats[seat]!;
    const v = variantOf(g);
    // Lay stud hands out for their final size so nothing shifts as cards arrive.
    const count = v.family === 'stud' ? 7 : v.hole;
    return { seat: this.spot(seat), index, count, hero: seat === g.hero, shown, up: this.open || (s.up[index] ?? false) };
  }

  private put(key: string, spot: CardSpot, card: number, p: Pose): CardThing {
    this.cards.get(key)?.t.remove();
    const t = this.stage.card();
    t.face!(card);
    t.place(p);
    const c = { t, p, spot, card };
    this.cards.set(key, c);
    return c;
  }
  private boardPose(i: number) {
    return this.stage.layout.board(i);
  }

  /** Draw the whole position at once: on load, after a resize, and when switching views. */
  sync() {
    // Mid-animation (a phone rotating, say): draw now, then once more when the events have finished.
    if (this.playing) this.stale = true;
    for (const c of this.cards.values()) c.t.remove();
    for (const c of this.bets.values()) c.t.remove();
    this.cards.clear();
    this.bets.clear();
    this.pot?.t.remove();
    this.pot = null;
    this.dealer?.t.remove();
    this.dealer = null;
    const g = this.g();
    const over = g.phase === 'done' || g.phase === 'over';
    for (const s of g.seats) if (!s.folded && !s.out) s.hole.forEach((card, i) => {
      const shown = over && s.up.every(Boolean) && s.id !== g.hero;
      const spot = this.spotFor(s.id, i, shown);
      const known = this.open || s.id === g.hero || s.up[i];
      this.put(`${s.id}.${i}`, spot, known ? card : -1, this.at(spot));
    });
    g.board.forEach((card, i) => this.put(`b.${i}`, { seat: -1, index: i, count: 5, hero: false, shown: false, up: true }, card, this.boardPose(i)));
    for (const s of g.seats) if (s.bet > 0) this.setBet(s.id, s.bet);
    const inPot = over ? 0 : g.seats.reduce((a, s) => a + s.total - s.bet, 0);
    if (inPot > 0) this.setPot(inPot);
    if (g.handNo > 0) {
      const t = this.stage.button();
      const p = this.stage.layout.button(this.spot(g.button));
      t.place(p);
      this.dealer = { t, p };
    }
    this.stage.render();
    this.hooks.layout();
  }

  private setBet(seat: number, amount: number, from?: Pose): ChipThing {
    let c = this.bets.get(seat);
    if (!c) {
      c = { t: this.stage.chips(), p: from ?? this.stage.layout.bet(this.spot(seat)), amount };
      this.bets.set(seat, c);
    }
    c.amount = amount;
    c.t.chips!(amount, this.g().stakes.bb);
    c.t.place(c.p);
    return c;
  }
  private setPot(amount: number) {
    if (!this.pot) this.pot = { t: this.stage.chips(), p: this.stage.layout.pot, amount };
    this.pot.amount = amount;
    this.pot.t.chips!(amount, this.g().stakes.bb);
    this.pot.t.place(this.pot.p);
  }

  async play(events: GameEvent[]) {
    this.playing = true;
    await this.run(events);
    this.playing = false;
    if (this.stale && !this.dead) {
      this.stale = false;
      this.sync();
    }
  }

  private async run(events: GameEvent[]) {
    let deals: Promise<void>[] = [];
    let n = 0;
    let antes = 0;
    for (const e of events) {
      if (this.dead) return;
      if (e.t !== 'deal' && deals.length) {
        await Promise.all(deals);
        deals = [];
        n = 0;
      }
      this.hooks.on(e);
      const L = this.stage.layout;
      switch (e.t) {
        case 'hand': {
          for (const c of this.cards.values()) c.t.remove();
          this.cards.clear();
          for (const c of this.bets.values()) c.t.remove();
          this.bets.clear();
          this.pot?.t.remove();
          this.pot = null;
          const to = L.button(this.spot(e.button));
          if (!this.dealer) {
            this.dealer = { t: this.stage.button(), p: to };
            this.dealer.t.place(to);
          } else await this.move(this.dealer, to, 260);
          break;
        }
        case 'post':
          if (e.kind === 'ante') {
            antes += e.amount;
            this.setPot(antes);
          } else {
            const c = this.setBet(e.seat, e.amount, L.bank(this.spot(e.seat)));
            void this.move(c, L.bet(this.spot(e.seat)), 220);
          }
          break;
        case 'deal': {
          const spot = this.spotFor(e.seat, e.index);
          spot.up = this.open || e.up;
          const known = spot.hero || spot.up;
          const to = this.at(spot);
          const c = this.put(`${e.seat}.${e.index}`, spot, known ? e.card : -1, { ...L.deck, a: 0 });
          c.p = { ...L.deck };
          deals.push(this.move(c, to, 300, L.arc, n++ * 62));
          break;
        }
        case 'action': {
          if (e.type === 'fold') await this.fold(e.seat);
          else if (e.amount > 0) {
            const old = this.bets.get(e.seat);
            const fly = { t: this.stage.chips(), p: L.bank(this.spot(e.seat)) };
            fly.t.chips!(e.amount, this.g().stakes.bb);
            await this.move(fly, L.bet(this.spot(e.seat)), 240, L.arc * 0.4);
            fly.t.remove();
            if (old) old.p = L.bet(this.spot(e.seat));
            this.setBet(e.seat, e.to);
            this.kick();
          } else await this.wait(140);
          break;
        }
        case 'discard':
          await Promise.all(e.indexes.map(async (i) => {
            const c = this.cards.get(`${e.seat}.${i}`);
            if (!c) return;
            this.cards.delete(`${e.seat}.${i}`);
            await this.move(c, { ...L.muck, flip: 0 }, 260, L.arc * 0.6);
            c.t.remove();
          }));
          break;
        case 'refund': {
          const c = this.bets.get(e.seat);
          if (!c) break;
          const left = c.amount - e.amount;
          if (left > 0) this.setBet(e.seat, left);
          else {
            this.bets.delete(e.seat);
            await this.move(c, L.bank(this.spot(e.seat)), 240);
            c.t.remove();
          }
          break;
        }
        case 'collect': {
          const all = [...this.bets.values()];
          this.bets.clear();
          await Promise.all(all.map((c) => this.move(c, { ...L.pot, a: 0.9 }, 300)));
          const sum = all.reduce((a, c) => a + c.amount, 0) + (this.pot?.amount ?? 0);
          for (const c of all) c.t.remove();
          this.setPot(sum);
          this.kick();
          break;
        }
        case 'board':
          for (let i = 0; i < e.cards.length; i++) {
            const c = this.put(`b.${e.from + i}`, { seat: -1, index: e.from + i, count: 5, hero: false, shown: false, up: true }, e.cards[i]!, { ...L.deck, flip: 0 });
            const p = this.move(c, this.boardPose(e.from + i), 380, L.arc, i * 90);
            if (i === e.cards.length - 1) await p;
          }
          await this.wait(160);
          break;
        case 'show': {
          const s = this.g().seats[e.seat]!;
          if (s.id === this.g().hero) break;
          await Promise.all(s.hole.map((card, i) => {
            const key = `${s.id}.${i}`;
            const spot = { ...this.spotFor(s.id, i, true), up: true };
            const c = this.cards.get(key) ?? this.put(key, spot, card, L.card({ ...spot, shown: false, up: false }));
            c.t.face!(card);
            c.card = card;
            c.spot = spot;
            return this.move(c, L.card(spot), 380, L.arc * 0.5, i * 40);
          }));
          break;
        }
        case 'win': {
          const from = this.pot;
          const c = { t: this.stage.chips(), p: from?.p ?? L.pot, amount: e.amount };
          c.t.chips!(e.amount, this.g().stakes.bb);
          c.t.place(c.p);
          if (from) {
            const left = from.amount - e.amount;
            if (left > 0) this.setPot(left);
            else {
              from.t.remove();
              this.pot = null;
            }
          }
          await this.move(c, L.bank(this.spot(e.seat)), 460, L.arc * 0.3);
          c.t.remove();
          this.kick();
          break;
        }
        case 'level':
        case 'bust':
          await this.wait(350);
          break;
        default:
      }
    }
    if (deals.length) await Promise.all(deals);
    this.kick();
  }

  private async fold(seat: number) {
    const mine = [...this.cards].filter(([k]) => k.startsWith(`${seat}.`));
    await Promise.all(mine.map(async ([k, c]) => {
      this.cards.delete(k);
      await this.move(c, { ...this.stage.layout.muck, flip: 0 }, 300, this.stage.layout.arc * 0.4);
      c.t.remove();
    }));
  }

  /** Lift the hero's chosen discards so the choice is visible on the table. */
  markDiscards(seat: number, marked: Set<number>) {
    for (const [k, c] of this.cards) {
      const [s, i] = k.split('.');
      if (Number(s) !== seat) continue;
      const base = this.stage.layout.card(c.spot);
      const up = marked.has(Number(i));
      void this.move(c, { ...base, y: base.y - (up ? this.stage.layout.arc * 0.55 : 0), a: 1 }, 130);
    }
  }

  /** Turn over folded hands after the action, for study. */
  reveal(seat: number, cards: number[]) {
    cards.forEach((card, i) => {
      const spot = { ...this.spotFor(seat, i, true), up: true };
      const c = this.put(`${seat}.${i}`, spot, card, this.stage.layout.card(spot));
      void this.move({ t: c.t, p: { ...c.p, flip: 0 } }, c.p, 300);
    });
  }

  /** Where the hero's cards are on screen, for tap targets. */
  heroSpots(): { x: number; y: number }[] {
    const g = this.g();
    return g.seats[g.hero]!.hole.map((_, i) => this.stage.project(this.stage.layout.card(this.spotFor(g.hero, i))));
  }

  destroy() {
    this.dead = true;
    cancelAnimationFrame(this.raf);
    this.stage.destroy();
  }
}
