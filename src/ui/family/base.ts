import type { App } from '../../app/app';
import { closeFamily, FAMILY_INFO, FAMILY_LEVELS, type FamilySave, type FamilyState, keepFamily, kept } from '../../app/family';
import { PACE } from '../../app/settings';
import type { Card } from '../../core/cards';
import { coachById } from '../../core/coaches';
import { Rng } from '../../core/rng';
import type { CardPut, CardStage } from '../../table/cards3d';
import { confirmSheet, face, h, icon, sheet, toast } from '../dom';
import { lookSheet, roomStyle } from '../look';
import { progressBar } from '../progress';
import { settingsForm } from '../settings';
import { play as sound, setSound } from '../sound';
import type { Look } from '../stage';
import type { DeckKind } from './pick';

const wait = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

export interface Tap {
  id: string;
  label: string;
  /** The card, or empty place, to touch. */
  on: CardPut;
  /** How much of it shows, when others cover it: across and down, 0 to 1. */
  show?: [number, number];
  off?: boolean;
  pressed?: boolean;
  run(): void;
}
export interface Label {
  text: string;
  x: number;
  y: number;
  cls?: string;
}
export interface Scene {
  cards: CardPut[];
  taps: Tap[];
  labels?: Label[];
  from?: Record<string, { x: number; y: number }>;
  deck?: { x: number; y: number };
  gone?: { x: number; y: number };
}
export interface Tip {
  text: string;
  why: string;
  /** Things to point at, by tap id. */
  at: string[];
}

/** Everything the family games share: the table, the panel, saving, taking back, and whose turn it is. */
export abstract class FamilyTable<G extends FamilyState> {
  readonly el: HTMLElement;
  protected stage: CardStage | null = null;
  protected dead = false;
  protected rng = Rng.random();
  protected felt = h('div', { class: 'felt' });
  protected over = h('div', { class: 'overlay' });
  protected news = h('p', { class: 'news', 'data-testid': 'news', 'aria-live': 'polite' });
  protected line = h('p', { class: 'readout', 'data-testid': 'score-line' });
  protected coachLine = h('p', { class: 'coach-line', hidden: true, 'data-testid': 'tip' });
  protected controls = h('div', { class: 'controls', 'data-testid': 'controls' });
  private sub = h('span', { 'data-testid': 'level' });
  private plates: { el: HTMLElement; sub: HTMLElement; note: HTMLElement }[] = [];
  private busy = false;
  /** Set after taking something back, so the next question waits to be asked. */
  protected quiet = false;
  private pointed: string[] = [];
  private look: Look;
  private size = '';
  private observer = new ResizeObserver(() => this.resize());
  private first = true;

  constructor(protected app: App, protected saved: FamilySave) {
    const info = FAMILY_INFO[this.g.game];
    this.look = saved.look ?? { view: app.settings.view, design: app.settings.design };
    this.el = h('main', { class: `table-screen family ${this.g.game}` },
      h('header', { class: 'tbar' },
        h('button', { class: 'round', 'aria-label': 'Leave the table', 'data-testid': 'leave', onclick: () => this.leave() }, icon('back')),
        h('div', { class: 'tinfo' }, h('strong', null, info.name), this.sub),
        h('button', { class: 'pill', 'data-testid': 'view', onclick: () => this.pickLook() }, 'View'),
        h('button', { class: 'round', 'aria-label': 'Table settings and rules', 'data-testid': 'menu', onclick: () => this.menu() }, icon('more'))),
      this.felt, h('section', { class: 'dock family-dock', 'aria-label': 'Your turn' }, this.news, this.line, h('div', { class: 'slot' }, this.coachLine, this.controls)));
    this.felt.append(this.over);
    this.players().slice(1).forEach((p, i) => {
      const sub = h('span', { class: 'stack' });
      const note = h('span', { class: 'note' });
      const el = h('div', { class: 'plate', 'data-testid': `seat-${i + 1}` }, face(p.avatar), h('span', { class: 'who' }, h('span', { class: 'name' }, p.name), sub), note);
      this.over.append(el);
      this.plates.push({ el, sub, note });
    });
    setSound(app.settings.sound);
  }

  protected get g(): G {
    return this.saved.g as G;
  }
  protected get kind(): DeckKind {
    return 'full';
  }
  protected players(): { name: string; avatar: string }[] {
    return 'seats' in this.g ? (this.g as { seats: { name: string; avatar: string }[] }).seats : [{ name: '', avatar: 'you' }];
  }
  protected name(i: number) {
    return this.players()[i]!.name;
  }
  protected get flat() {
    return false;
  }
  protected get extra(): 'jokers' | 'colours' | undefined {
    return undefined;
  }

  // --- What each game says about itself -------------------------------------------------------
  protected abstract scene(st: CardStage): Scene;
  /** Whose turn it is, or -1. */
  protected abstract turn(): number;
  protected abstract tell(): string;
  protected abstract score(): string;
  protected abstract buttons(): (Node | null)[];
  /** The next thing that happens without you, after a pause. */
  protected abstract auto(): { ms: number; run(): void } | null;
  protected abstract tip(): Tip | null;
  protected abstract about(i: number): { sub: string; note: string };
  protected abstract ending(): { won: boolean; text: string; places: { mine: number; others: number[] } | null } | null;
  /** Ask for what only you can see, at a real table. */
  protected ask(): void {}
  protected get subtitle() {
    return this.g.manual ? 'Real cards' : FAMILY_INFO[this.g.game].rated ? FAMILY_LEVELS[this.saved.level - 1]!.name : '';
  }

  // --- Setting up ----------------------------------------------------------------------------
  async start() {
    await this.mount();
    this.observer.observe(this.felt);
    void this.loop();
  }
  private async mount() {
    roomStyle(this.el, this.look.design);
    const bar = progressBar('Setting up the table');
    this.felt.append(bar.el);
    try {
      const { createCards3D } = await import('../../table/cards3d');
      const S = this.app.settings;
      const st = await createCards3D({ deck: S.deck, view: this.look.view, design: this.look.design, extra: this.extra, flat: this.flat, progress: (x) => bar.set(0.4 + x * 0.55, 'Shuffling the cards') });
      if (this.dead) return st.destroy();
      this.stage = st;
      st.speed = this.pace();
      st.setBack(S.back);
      st.canvas.setAttribute('aria-hidden', 'true');
      st.seat(this.players().map((p, i) => (i ? p.avatar : null)));
      this.felt.prepend(st.canvas);
      this.size = '';
      this.resize();
    } catch (e) {
      console.error(e);
      this.felt.prepend(h('p', { class: 'problem' }, 'The table could not be drawn. Check that WebGL is on in your browser and that you are online for the first load.'));
    } finally {
      bar.el.remove();
    }
  }
  protected pace() {
    return matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : PACE[this.app.settings.pace];
  }
  private resize() {
    const r = this.felt.getBoundingClientRect();
    const size = `${Math.round(r.width)}x${Math.round(r.height)}`;
    if (!this.stage || r.width < 10 || size === this.size) return;
    this.size = size;
    this.stage.resize(r.width, r.height);
    this.felt.classList.toggle('people', this.stage.people);
    void this.paint(true);
    if (!this.busy) this.taps();
  }

  // --- Showing ---------------------------------------------------------------------------------
  private async paint(jump = false) {
    const st = this.stage;
    this.sub.textContent = this.subtitle;
    this.news.textContent = this.tell();
    this.line.textContent = this.score();
    const turn = this.turn();
    this.plates.forEach((p, k) => {
      const a = this.about(k + 1);
      p.sub.textContent = a.sub;
      p.note.textContent = a.note;
      p.note.className = `note ${a.note ? 'check' : ''}`;
      p.el.classList.toggle('turn', turn === k + 1);
    });
    if (!st) return;
    st.turn(turn > 0 ? turn : -1);
    const s = this.scene(st);
    this.over.querySelectorAll('.tap, .tag').forEach((x) => x.remove());
    this.place(st);
    for (const l of s.labels ?? []) {
      const at = st.at(l.x, l.y);
      this.over.append(h('span', { class: `tag ${l.cls ?? ''}`, style: { transform: `translate(${at.x}px, ${at.y}px) translate(-50%, -50%)` } }, l.text));
    }
    await st.lay(s.cards, { from: s.from, deck: s.deck, gone: s.gone, jump: jump || this.first });
    this.first = false;
  }
  private taps() {
    const st = this.stage;
    this.over.querySelectorAll('.tap').forEach((x) => x.remove());
    if (!st || this.dead) return;
    for (const t of this.scene(st).taps) {
      const r = st.rect(t.on);
      const [sx, sy] = t.show ?? [1, 1];
      this.over.append(h('button', {
        class: `tap ${this.pointed.includes(t.id) ? 'point' : ''}`, 'aria-label': t.label, 'data-testid': t.id, 'aria-disabled': t.off ? 'true' : undefined, 'aria-pressed': t.pressed === undefined ? undefined : String(t.pressed),
        style: { left: `${r.x}px`, top: `${r.y}px`, width: `${r.w * sx}px`, height: `${r.h * sy}px` }, onclick: () => {
          if (!this.busy) t.run();
        },
      }));
    }
  }
  private place(st: CardStage) {
    const W = this.felt.clientWidth;
    this.plates.forEach((p, k) => {
      const a = st.plate(k + 1);
      const w = p.el.offsetWidth / 2 + 3;
      p.el.style.transform = `translate(${Math.max(w, Math.min(W - w, a.x))}px, ${Math.max(st.people ? 58 : 30, a.y)}px) translate(-50%, ${st.people ? '-100%' : '-50%'})`;
    });
  }
  private dock() {
    const end = this.ending();
    if (end) return this.finished(end);
    this.controls.replaceChildren(...this.buttons().filter((x): x is Node => !!x));
  }

  /** Let everything happen that does not need you, then wait for a tap. */
  protected async loop(): Promise<void> {
    if (this.busy || this.dead) return;
    this.busy = true;
    for (;;) {
      await this.paint();
      if (this.dead) return;
      const next = this.ending() ? null : this.auto();
      if (!next) break;
      this.controls.replaceChildren(h('p', { class: 'waiting' }, this.turn() > 0 ? `${this.name(this.turn())} is playing` : ''));
      this.over.querySelectorAll('.tap').forEach((x) => x.remove());
      await wait(next.ms * Math.max(this.pace(), 0.02));
      if (this.dead) return;
      next.run();
      this.keep();
    }
    this.busy = false;
    this.taps();
    this.dock();
    const quiet = this.quiet;
    this.quiet = false;
    if (!quiet && !this.ending() && !document.querySelector('dialog[open]')) this.ask();
  }

  /** Something you did. It can be taken back in Solitaire and at a real table. */
  protected act(f: () => void, noise: Parameters<typeof sound>[0] = 'deal') {
    if (this.busy || this.dead) return;
    const before = JSON.stringify(this.g);
    try {
      f();
    } catch (e) {
      return toast(e instanceof Error ? e.message : 'That is not possible here');
    }
    if (this.g.manual || this.g.game === 'patience') this.saved.past = [...this.saved.past, before].slice(-120);
    this.saved.turns++;
    this.pointed = [];
    this.coachLine.hidden = true;
    sound(noise);
    this.keep();
    void this.loop();
  }
  protected undo() {
    const last = this.saved.past.pop();
    if (this.busy || !last) return;
    const moves = this.g.game === 'patience' ? this.g.moves : 0;
    this.saved.g = JSON.parse(last) as G;
    if (this.saved.g.game === 'patience') this.saved.g.moves = moves + 1;
    this.pointed = [];
    this.coachLine.hidden = true;
    this.quiet = true;
    this.keep();
    void this.loop();
  }
  protected undoBtn() {
    return this.g.manual || this.g.game === 'patience' ? h('button', { class: 'btn', 'data-testid': 'undo', disabled: !this.saved.past.length, onclick: () => this.undo() }, 'Undo') : null;
  }
  protected keep() {
    if (this.saved.done) return;
    const k = kept(this.app, this.g.game);
    k.save = this.saved;
    void keepFamily(this.app, this.g.game, k).catch(() => toast('This game could not be saved. Check your connection.'));
  }

  // --- The coach ----------------------------------------------------------------------------------
  protected hintBtn() {
    const c = coachById(this.app.profile.coachId);
    return this.app.settings.hints ? h('button', { class: 'ask', 'aria-label': `Ask ${c.name} for a hint`, 'data-testid': 'hint', onclick: () => {
      const t = this.tip();
      if (!t) return toast('There is nothing useful left to do here');
      this.saved.hints++;
      this.pointed = t.at;
      this.coachLine.hidden = false;
      this.coachLine.replaceChildren(h('strong', null, t.text), ' ', t.why);
      this.taps();
    } }, face(c.id)) : null;
  }

  // --- The end ---------------------------------------------------------------------------------------
  private finished(end: NonNullable<ReturnType<FamilyTable<G>['ending']>>) {
    const fresh = !this.saved.done;
    const d = closeFamily(this.app, this.saved, end.won, end.places);
    if (fresh) sound(end.won ? 'win' : 'bust');
    this.news.textContent = end.text;
    this.coachLine.hidden = !d.change;
    if (d.change) this.coachLine.replaceChildren(`${FAMILY_INFO[this.g.game].name} rating`, ': ', h('strong', { 'data-testid': 'rating' }, String(d.change.after)), ' ', h('span', { class: d.change.delta >= 0 ? 'up' : 'down' }, `(${d.change.delta >= 0 ? '+' : ''}${d.change.delta})`));
    this.controls.replaceChildren(h('div', { class: 'acts' },
      h('button', { class: 'btn', 'data-testid': 'done', onclick: () => this.app.go('family') }, 'Done'),
      h('button', { class: 'btn primary', 'data-testid': 'again', onclick: () => this.app.go(`family/${this.g.game}/again`) }, 'Play again')));
  }
  private leave() {
    if (this.saved.done) return this.app.go('family');
    const s = sheet('Leave the table?', [h('p', null, 'Your game is saved after every move. Come back to it from the Family screen whenever you like.'),
      h('div', { class: 'stack-btns' }, h('button', { class: 'btn primary', 'data-testid': 'save-leave', onclick: () => {
        s.close();
        this.app.go('family');
      } }, 'Save and leave'),
      h('button', { class: 'btn', 'data-testid': 'drop', onclick: async () => {
        s.close();
        if (!(await confirmSheet('Drop this game?', 'It ends here, without a result.', 'Drop it'))) return;
        const k = kept(this.app, this.g.game);
        this.dead = true;
        await keepFamily(this.app, this.g.game, { ...k, save: null });
        this.app.go('family');
      } }, 'Drop this game'))]);
  }
  private menu() {
    const S = this.app.settings;
    const { deck, design } = S;
    sheet('Table', [h('h3', null, 'How to play'), h('ul', { class: 'rules' }, FAMILY_INFO[this.g.game].rules.map((r) => h('li', null, r))), settingsForm(this.app, true)], { onClose: () => {
      setSound(S.sound);
      if (design !== S.design) this.look.design = S.design;
      if (deck !== S.deck) {
        this.stage?.destroy();
        this.stage = null;
        this.first = true;
        return void this.mount().then(() => this.after());
      }
      roomStyle(this.el, this.look.design);
      this.stage?.setDesign(this.look.design);
      this.stage?.setBack(S.back);
      if (this.stage) this.stage.speed = this.pace();
      this.after();
    } });
  }
  private after() {
    if (this.busy) return;
    this.quiet = true;
    void this.loop();
  }
  private pickLook() {
    lookSheet(this.app, this.look, () => {
      this.saved.look = { ...this.look };
      this.keep();
      roomStyle(this.el, this.look.design);
      this.stage?.setView(this.look.view);
      this.stage?.setDesign(this.look.design);
      this.size = '';
      this.resize();
      this.after();
    });
  }
  destroy() {
    this.dead = true;
    this.observer.disconnect();
    this.stage?.destroy();
    this.stage = null;
  }

  // --- Laying cards out ----------------------------------------------------------------------------------
  /** Your hand along the front edge, in two rows when it gets long. */
  protected hand(cards: Card[], st: CardStage, o: { up?: Set<Card>; s?: number } = {}): { put: CardPut; show: [number, number] }[] {
    const { x, z } = st.area;
    const rows = cards.length > (x > 3 ? 18 : 10) ? 2 : 1;
    const per = Math.ceil(cards.length / rows);
    const s = Math.min(o.s ?? 1.2, rows > 1 ? 1 : 1.2);
    const w = 0.62 * s;
    return cards.map((c, i) => {
      const r = Math.floor(i / per);
      const n = r === rows - 1 ? cards.length - per * r : per;
      const k = i - r * per;
      const gap = n > 1 ? Math.min(w * 1.02, (2 * x - 0.12 - w) / (n - 1)) : 0;
      const y = z - 0.44 * s - 0.04 - (rows - 1 - r) * 0.6 * s;
      return { put: { key: `c${c}`, card: c, up: true, x: (k - (n - 1) / 2) * gap, y: y - (o.up?.has(c) ? 0.22 : 0), z: 20 + i, s, stand: true }, show: [k === n - 1 ? 1 : Math.min(1, gap / w), rows > 1 && r === 0 ? 0.66 : 1] };
    });
  }
  /** Face-down cards in front of another player. */
  protected backs(seat: number, n: number, st: CardStage): CardPut[] {
    const at = st.spot(seat);
    const show = Math.min(n, 10);
    const gap = Math.min(0.17, 0.95 / Math.max(1, show));
    return Array.from({ length: show }, (_, i) => ({ key: `b${seat}.${i}`, card: -1, up: false, x: at.x + (i - (show - 1) / 2) * gap, y: at.y, z: i, s: 0.55 }));
  }
}
