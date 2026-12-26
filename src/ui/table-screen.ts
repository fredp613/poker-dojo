import type { Analysis, Odds } from '../core/ai/analysis';
import { cardLabel, cardToString, RANKS, suitOf, SUIT_GLYPHS } from '../core/cards';
import { act, type Action, type GameEvent, legal, type Legal, potTotal, reload, startHand, viewFor } from '../core/engine';
import { CATEGORY_NAMES } from '../core/eval';
import { coachById, dress, reaction } from '../core/coaches';
import { judge } from '../core/ai/analysis';
import { levelAt } from '../core/tournament';
import { describeHand, VARIANTS } from '../core/variants';
import type { DecisionRecord } from '../db/schema';
import type { App } from '../app/app';
import { closeGame, closeHand, gradeDecision, money, resultText, type SavedGame } from '../app/session';
import { PACE, standingHelp } from '../app/settings';
import { Show } from '../table/show';
import { confirmSheet, face, h, icon, sheet, toast } from './dom';
import { hintSheet } from './hint-sheet';
import { characterOf, growAll, keepCharacters, mindsOf, whim } from '../app/minds';
import { afterHand, type Mind, outcome, tableTalk, toneOf } from '../core/mind';
import { chatty, type Cue, line } from '../core/talk';
import { MOOD_INFO, moodMark, playerSheet } from './player-sheet';
import { progressBar } from './progress';
import { rack } from './rack';
import { gradeMark, handReview } from './review';
import { settingsForm } from './settings';
import { play, setSound } from './sound';
import { createStage, type Look } from './stage';
import { lookSheet, roomStyle } from './look';
import { badge, badgeText, clearOfHand, facing, placeBet, placePlate, settleStage, spreadPlates, signalOf } from './signals';
import type { Signal } from '../table/looks';
import { beginReplay } from '../core/replay';
import { endingScreen } from './ending';

interface Plate {
  el: HTMLElement;
  stack: HTMLElement;
  mood: HTMLElement;
  note: HTMLElement;
  betEl: HTMLElement;
  chips: number;
  bet: number;
}

const wait = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));
const pct = (x: number) => `${Math.round(x * 100)}%`;

export class TableScreen {
  readonly el: HTMLElement;
  protected felt = h('div', { class: 'felt' });
  protected over = h('div', { class: 'overlay' });
  protected potEl = h('div', { class: 'pot-label', 'data-testid': 'pot' });
  protected title = h('strong');
  protected sub = h('span', { 'data-testid': 'level' });
  protected dock = h('section', { class: 'dock', 'aria-label': 'Your turn' });
  protected say = h('p', { class: 'sr', 'aria-live': 'polite', 'data-testid': 'say' });
  protected cardsText = h('p', { class: 'sr', 'data-testid': 'cards' });
  protected viewBtn = h('button', { class: 'pill', 'data-testid': 'view', onclick: () => this.pickLook() }, 'View');
  protected panelBtn = h('button', { class: 'round', 'data-testid': 'panel', onclick: () => this.setPanel(this.app.settings.panel === 'slim' ? 'full' : 'slim') });
  protected moodBtn = h('button', { class: 'my-mood', 'data-testid': 'my-mood', 'aria-haspopup': 'dialog', onclick: () => this.meet(this.g.hero) });
  protected peekBtn = h('button', { class: 'peek', 'data-testid': 'peek', 'aria-label': 'Look at your cards', hidden: true }, h('span', null, 'Hold to look'));
  protected looking = false;
  protected recentTalk: string[] = [];
  protected quietUntil = 0;
  protected news = h('p', { class: 'news', 'data-testid': 'news' });
  protected look: Look;
  protected bar = rack();
  protected readout = h('p', { class: 'readout', 'data-testid': 'readout' });
  protected hand = h('div', { class: 'me' });
  protected controls = h('div', { class: 'controls', 'data-testid': 'controls' });
  protected coachLine = h('p', { class: 'coach-line', hidden: true });
  protected plates = new Map<number, Plate>();
  protected show: Show | null = null;
  protected dead = false;
  protected rushing = false;
  protected decisions: Promise<void>[] = [];
  protected pending: { analysis: Promise<Analysis>; at: string } | null = null;
  protected lastOdds: Odds | null = null;
  protected marked = new Set<number>();
  protected potShown = 0;
  protected handBb = 0;
  protected observer: ResizeObserver;
  protected askedHint = false;
  protected lastRecords: DecisionRecord[] = [];
  protected size = '';

  constructor(protected app: App, protected saved: SavedGame) {
    const v = VARIANTS[this.g.variant];
    this.look = saved.look ?? { view: app.settings.view, design: app.settings.design };
    this.title.textContent = v.name;
    this.el = h('main', { class: 'table-screen' },
      h('header', { class: 'tbar' },
        h('button', { class: 'round', 'aria-label': 'Leave the table', 'data-testid': 'leave', onclick: () => this.leave() }, icon('back')),
        h('div', { class: 'tinfo' }, this.title, this.sub),
        this.viewBtn, this.panelBtn,
        h('button', { class: 'round', 'aria-label': 'Table settings and rules', onclick: () => this.menu() }, icon('more'))),
      this.felt, this.dock);
    this.felt.append(this.over);
    this.over.append(this.potEl, this.peekBtn);
    this.peekable();
    this.paintPanel();
    const sized = v.structure !== 'FL';
    this.dock.append(this.news, h('div', { class: 'odds' }, this.bar.el, this.readout), this.hand, h('div', { class: `slot ${sized ? 'tall' : app.settings.suggest ? 'mid' : ''}` }, this.coachLine, this.controls), this.say, this.cardsText);
    this.observer = new ResizeObserver(() => this.resize());
    setSound(app.settings.sound);
  }

  protected get g() {
    return this.saved.g;
  }
  protected get me() {
    return this.g.seats[this.g.hero]!;
  }
  protected fmt = (n: number) => money(this.g, n);
  /** What was typed in the amount box, in chips. */
  protected parse(text: string) {
    const x = Number(text.replace(/[^\d.]/g, ''));
    return Math.round(this.g.cents ? x * 100 : x);
  }
  protected plain = (n: number) => (this.g.cents && n % 100 ? (n / 100).toFixed(2) : String(this.g.cents ? n / 100 : n));
  /** Do the players have feelings? Real people keep theirs to themselves. */
  protected get moods() {
    return this.app.settings.moods && !this.g.manual;
  }
  protected get known() {
    return this.me.hole.length > 0 && this.me.hole.every((c) => c >= 0);
  }

  async start() {
    this.buildPlates();
    await this.mount();
    this.observer.observe(this.felt);
    this.syncText();
    void this.loop();
  }

  protected async mount(): Promise<void> {
    roomStyle(this.el, this.look.design);
    const bar = progressBar('Setting up the table');
    this.felt.append(bar.el);
    const stage = await createStage(this.app.settings, this.look, bar.set).catch((e) => {
      console.error(e);
      return null;
    });
    bar.el.remove();
    if (!stage) {
      this.felt.prepend(h('p', { class: 'problem' }, 'The table could not be drawn. Check that WebGL is on in your browser and that you are online for the first load.'));
      return;
    }
    if (this.dead) return stage.destroy();
    this.felt.prepend(stage.canvas);
    stage.canvas.setAttribute('aria-hidden', 'true');
    stage.setBack(this.app.settings.back);
    this.show = new Show(stage, () => this.g, { on: (e) => this.onEvent(e), layout: () => this.place() });
    this.show.speed = this.speed();
    this.show.covered = this.hidden();
    this.resize(true);
  }

  // --- The panel --------------------------------------------------------------------------
  protected setPanel(p: 'full' | 'slim') {
    this.app.set('panel', p);
    this.paintPanel();
    if (this.g.toAct === this.g.hero && this.g.phase === 'bet' && this.pending) this.betControls(legal(this.g));
    if (this.lastOdds && this.pending) this.showOdds(this.lastOdds);
  }
  protected paintPanel() {
    const slim = this.app.settings.panel === 'slim';
    this.dock.classList.toggle('slim', slim);
    this.panelBtn.replaceChildren(icon(slim ? 'full' : 'slim'));
    this.panelBtn.setAttribute('aria-label', slim ? 'Show the full panel' : 'Show the minimal panel');
  }

  // --- Lifting your cards ----------------------------------------------------------------
  /** Your cards are face down unless you must choose which to swap, or the hand is over. */
  protected hidden() {
    const g = this.g;
    return this.app.settings.peek && g.phase !== 'done' && g.phase !== 'over' && !(g.phase === 'draw' && g.toAct === g.hero);
  }
  protected peekable() {
    const b = this.peekBtn;
    let from = 0;
    const lift = (x: number, ms = 0) => {
      this.looking = x > 0.3;
      b.classList.toggle('up', this.looking);
      this.show?.peek(x, ms);
      this.paintHand();
    };
    b.addEventListener('pointerdown', (e) => {
      from = e.clientY;
      b.setPointerCapture(e.pointerId);
      lift(0.62, 130);
    });
    b.addEventListener('pointermove', (e) => {
      if (b.hasPointerCapture(e.pointerId) && Math.abs(from - e.clientY) > 6) lift(Math.max(0, Math.min(1, 0.62 + (from - e.clientY) / 90)));
    });
    const drop = () => lift(0, 170);
    b.addEventListener('lostpointercapture', drop);
    b.addEventListener('contextmenu', (e) => e.preventDefault());
    b.addEventListener('keydown', (e) => {
      if ((e.key === 'Enter' || e.key === ' ') && !e.repeat) {
        e.preventDefault();
        lift(this.looking ? 0 : 1, 170);
      }
    });
    b.addEventListener('blur', drop);
  }
  /** Keep the cards, the lift area over them and the hand's name in step. */
  protected paintPeek() {
    const on = this.hidden() && this.known && !this.me.folded;
    this.show?.cover(this.hidden());
    this.peekBtn.hidden = !on;
    if (on && this.show) {
      const at = this.show.heroSpots();
      const w = this.show.stage.heroWidth;
      const x0 = at[0]!.x - w / 2;
      const x1 = at.at(-1)!.x + w / 2;
      this.peekBtn.style.cssText = `width:${x1 - x0}px;height:${w * 1.4}px;transform:translate(${x0}px, ${at[0]!.y - w * 0.7}px)`;
    }
  }

  // --- Feelings and talk -------------------------------------------------------------------
  protected get minds(): Mind[] {
    return mindsOf(this.app, this.saved);
  }
  protected paintMoods() {
    const on = this.moods;
    this.moodBtn.hidden = !on;
    if (!on) return;
    for (const s of this.g.seats) {
      const m = this.minds[s.id]!;
      const p = this.plates.get(s.id)!;
      p.mood.replaceChildren(...(on && !s.out ? [moodMark(m.mood)] : []));
      if (s.id !== this.g.hero) this.show?.stage.mood(this.show.spot(s.id), on ? m.mood : null);
    }
    const mine = this.minds[this.g.hero]!;
    this.moodBtn.hidden = !on;
    this.moodBtn.replaceChildren(moodMark(mine.mood), MOOD_INFO[mine.mood].name);
    this.moodBtn.setAttribute('aria-label', `You look ${MOOD_INFO[mine.mood].name.toLowerCase()}. Open your card`);
  }
  protected meet(seat: number) {
    if (!this.app.settings.moods) return toast('Turn on moods in the settings to see how players feel');
    playerSheet(this.app, this.saved, seat, this.minds, {
      changed: () => {
        this.paintMoods();
        this.persist();
      },
      said: (id, cue) => this.speak(id, cue, true),
    });
  }
  /** Maybe say something. `sure` skips the dice. */
  protected speak(seat: number, cue: Cue, sure = false) {
    const S = this.app.settings;
    const s = this.g.seats[seat];
    if (!this.moods || !S.trash || this.rushing || !s || seat === this.g.hero || (s.out && !sure) || (!sure && performance.now() < this.quietUntil)) return;
    const mood = this.minds[seat]!.mood;
    if (!sure && whim.next() > chatty(characterOf(this.app, s.avatar).traits, mood, cue)) return;
    const text = line(cue, mood, whim, this.recentTalk);
    this.recentTalk = [text, ...this.recentTalk].slice(0, 14);
    this.quietUntil = performance.now() + 5200;
    this.bubble(seat, text);
  }
  protected bubble(seat: number, text: string) {
    this.over.querySelectorAll('.bubble').forEach((x) => x.remove());
    const st = this.show?.stage;
    if (!st || this.dead) return;
    const el = h('div', { class: 'bubble', 'data-testid': 'bubble' }, text);
    this.over.append(el);
    const a = st.plate(this.show!.spot(seat));
    const w = el.offsetWidth;
    const W = this.felt.clientWidth;
    const x = Math.max(w / 2 + 6, Math.min(W - w / 2 - 6, a.x));
    el.style.setProperty('--nib', `${Math.max(-w / 2 + 14, Math.min(w / 2 - 14, a.x - x))}px`);
    el.style.left = `${x - w / 2}px`;
    el.style.top = `${Math.max(st.people ? 66 : 34, a.y + (st.people ? 8 : 36))}px`;
    this.say.textContent = `${this.g.seats[seat]!.name} says: ${text}`;
    const life = 1900 + text.length * 45;
    setTimeout(() => el.classList.add('off'), life);
    setTimeout(() => el.remove(), life + 320);
  }
  /** Called once per finished hand: everyone reacts, then maybe somebody has something to say. */
  protected react() {
    if (!this.moods) return;
    const g = this.g;
    const minds = this.minds;
    const out = g.seats.map((s) => outcome(g, s.id));
    for (const s of g.seats) if (s.total > 0 || s.stack > 0) {
      const c = characterOf(this.app, s.avatar);
      afterHand(minds[s.id]!, c, out[s.id]!, whim);
      c.hands++;
      c.bestPot = Math.max(c.bestPot, Math.round(out[s.id]!.potBb * 10) / 10);
    }
    const pair = (id: number) => ({ m: minds[id]!, ch: characterOf(this.app, g.seats[id]!.avatar) });
    tableTalk(g.seats.filter((s) => s.id !== g.hero && !s.out).map((s) => pair(s.id)), pair(g.hero));
    void keepCharacters(this.app, g.seats.map((s) => s.avatar)).catch(() => {});
    this.paintMoods();

    const mine = out[g.hero]!;
    const beaten = g.seats.filter((s) => s.id !== g.hero && !s.out && out[s.id]!.badBeat)[0];
    const by = [...g.seats].filter((s) => s.id !== g.hero && !s.out).sort((a, b) => Math.abs(out[b.id]!.swing) - Math.abs(out[a.id]!.swing));
    if (beaten) return this.speak(beaten.id, 'badbeat');
    const top = by[0];
    if (!top) return;
    const x = out[top.id]!;
    if (mine.swing < -0.25 && x.won) return this.speak(top.id, 'heroLost');
    if (mine.swing > 0.25) return this.speak(top.id, x.swing < -0.2 ? 'lose' : 'heroWon');
    this.speak(top.id, x.won ? (x.swing > 0.5 ? 'bigwin' : 'win') : 'lose');
  }

  protected speed() {
    const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
    return calm || this.rushing ? 0 : PACE[this.app.settings.pace];
  }

  protected pickLook() {
    const before = { ...this.look };
    lookSheet(this.app, this.look, () => {
      this.saved.look = { ...this.look };
      this.persist();
      const st = this.show?.stage;
      if (!st) return;
      roomStyle(this.el, this.look.design);
      if (this.look.design !== before.design) st.setDesign(this.look.design);
      if (this.look.view !== before.view) {
        st.setView(this.look.view);
        this.resize(true);
        if (this.marked.size) this.show!.markDiscards(this.g.hero, this.marked);
      }
      Object.assign(before, this.look);
    });
  }

  /** New card faces need a new texture, so the stage is rebuilt. */
  protected async rebuild() {
    this.show?.destroy();
    this.show = null;
    await this.mount();
    this.syncText();
  }

  protected resize(force = false) {
    const r = this.felt.getBoundingClientRect();
    const size = `${Math.round(r.width)}x${Math.round(r.height)}`;
    if (!this.show || r.width < 10 || (size === this.size && !force)) return;
    this.size = size;
    const v = VARIANTS[this.g.variant];
    this.show.stage.resize(r.width, r.height, this.g.seats.length, v.family === 'stud' ? 7 : v.hole);
    this.show.sync();
  }

  // --- Labels over the table -----------------------------------------------------------
  protected buildPlates() {
    for (const s of this.g.seats) {
      const stack = h('span', { class: 'stack' });
      const note = h('span', { class: 'note' });
      const mood = h('span', { class: 'mood-at' });
      const el = h('button', { class: `plate ${s.id === this.g.hero ? 'hero' : ''}`, 'data-testid': `seat-${s.id}`, 'aria-haspopup': 'dialog', onclick: () => this.meet(s.id) },
        s.id === this.g.hero ? null : face(s.avatar), h('span', { class: 'who' }, h('span', { class: 'name' }, s.name, mood), stack), note);
      const betEl = h('div', { class: 'bet-label', hidden: true });
      this.over.append(betEl);
      if (s.id !== this.g.hero) this.over.append(el);
      this.plates.set(s.id, { el, stack, mood, note, betEl, chips: s.stack, bet: 0 });
    }
  }

  protected place() {
    if (!this.show) return;
    const st = this.show.stage;
    this.felt.dataset.view = this.look.view;
    this.felt.classList.toggle('people', st.people);
    this.felt.classList.toggle('crowd', this.g.seats.length > 6);
    settleStage(st, this.g);
    this.paintMoods();
    this.paintPeek();
    for (const [id, p] of this.plates) {
      const spot = this.show.spot(id);
      if (id !== this.g.hero) placePlate(st, spot, p.el, this.felt.clientWidth);
      placeBet(st, spot, p.betEl);
    }
    spreadPlates(st, [...this.plates].filter(([id]) => id !== this.g.hero).map(([, p]) => p.el), this.felt.clientWidth);
    const pot = st.project(st.layout.pot);
    this.potEl.style.transform = `translate(${pot.x}px, ${clearOfHand(st, pot.y + 14)}px) translate(-50%, 0)`;
    this.discardButtons();
  }

  /** Read everything straight from the game: used on load and after each hand. */
  protected syncText() {
    const g = this.g;
    for (const s of g.seats) {
      const p = this.plates.get(s.id)!;
      p.chips = s.stack;
      p.bet = s.bet;
      this.mark(s.id);
    }
    if (this.show) settleStage(this.show.stage, g);
    this.paintPeek();
    this.potShown = g.phase === 'done' || g.phase === 'over' ? 0 : potTotal(g) - g.seats.reduce((a, s) => a + s.bet, 0);
    this.paint();
  }

  /** Bring a seat's badge in line with the engine. */
  protected mark(id: number, pop = false) {
    const s = this.g.seats[id]!;
    const p = this.plates.get(id)!;
    const live = this.g.phase === 'bet' || this.g.phase === 'draw';
    const kind = signalOf(s, live && s.hole.length > 0);
    if (s.out) badge(p.note, p.el, 'none', this.outText(s.place), pop);
    else badge(p.note, p.el, kind, badgeText(s, kind, this.fmt), pop);
    p.betEl.dataset.kind = kind;
  }
  protected outText(place: number) {
    return place ? `Out, ${ordinal(place)}` : 'Away';
  }
  protected act3d(id: number, s: Signal) {
    if (this.show) this.show.stage.signal(this.show.spot(id), s);
  }

  protected paint() {
    const g = this.g;
    for (const [id, p] of this.plates) {
      const s = g.seats[id]!;
      p.stack.textContent = this.fmt(p.chips);
      p.el.classList.toggle('folded', s.folded && g.handNo > 0);
      p.el.classList.toggle('out', s.out);
      p.el.classList.toggle('turn', g.toAct === id && (g.phase === 'bet' || g.phase === 'draw'));
      p.betEl.hidden = p.bet === 0;
      p.betEl.textContent = this.fmt(p.bet);
    }
    this.potEl.hidden = this.potShown === 0;
    this.potEl.textContent = `Pot ${this.fmt(this.potShown)}`;
    const st = g.stakes;
    const v = VARIANTS[g.variant];
    const stakes = v.family === 'stud' || v.structure === 'FL' ? `Bets ${this.fmt(st.bb)} and ${this.fmt(st.bb * 2)}` : v.id === 'short' ? `Blind ${this.fmt(st.bb)}, ante ${this.fmt(Math.round(st.bb / 2))}` : `Blinds ${this.fmt(st.sb)}/${this.fmt(st.bb)}${st.ante ? `, ante ${this.fmt(st.ante)}` : ''}`;
    if (g.mode === 'tournament' && !g.manual) {
      const left = g.handsPerLevel - ((Math.max(1, g.handNo) - 1) % g.handsPerLevel) - 1;
      this.sub.textContent = `${stakes}. ${left === 0 ? 'Up next hand' : `Up in ${left + 1} hands`}`;
    } else this.sub.textContent = stakes;
    this.paintHand();
    this.cardsText.textContent = `Your cards: ${this.me.hole.filter((c) => c >= 0).map(cardLabel).join(', ') || 'none'}. Board: ${g.board.map(cardLabel).join(', ') || 'none'}.`;
  }
  protected paintHand() {
    const g = this.g;
    const secret = this.hidden() && !this.looking && !this.me.folded && this.me.hole.length > 0;
    const mine = this.me.folded || !this.known ? '' : secret ? 'Cards face down' : describeHand(VARIANTS[g.variant], this.me.hole, g.board);
    this.hand.replaceChildren(h('span', { class: `made ${mine.length > 28 ? 'long' : ''}`, 'data-testid': 'made' }, this.me.folded && g.handNo > 0 && g.phase !== 'done' ? 'Folded' : mine), this.moods ? this.moodBtn : '', h('span', { class: 'stack', 'data-testid': 'my-stack' }, this.fmt(this.plates.get(g.hero)!.chips)));
  }

  protected onEvent(e: GameEvent) {
    const p = 'seat' in e ? this.plates.get(e.seat) : undefined;
    const name = 'seat' in e ? (e.seat === this.g.hero ? 'You' : this.g.seats[e.seat]!.name) : '';
    switch (e.t) {
      case 'hand':
        for (const s of this.g.seats) {
          const q = this.plates.get(s.id)!;
          q.chips = s.startStack;
          q.bet = 0;
          badge(q.note, q.el, 'none', s.out ? this.outText(s.place) : '');
          q.el.classList.remove('winner');
          this.act3d(s.id, 'none');
        }
        this.potShown = 0;
        break;
      case 'post':
        p!.chips -= e.amount;
        if (e.kind === 'ante') this.potShown += e.amount;
        else p!.bet += e.amount;
        break;
      case 'deal':
        play('deal');
        break;
      case 'action': {
        p!.chips -= e.amount;
        if (e.amount) p!.bet = e.to;
        const what = e.type === 'fold' ? 'Fold' : e.type === 'check' ? 'Check' : e.allIn ? 'All in' : e.type === 'call' ? 'Call' : e.opening ? 'Bet' : 'Raise';
        const kind: Signal = e.type === 'raise' ? (e.allIn ? 'allin' : 'raise') : e.allIn ? 'allin' : e.type === 'draw' ? 'none' : e.type;
        badge(p!.note, p!.el, kind, what === 'Raise' || what === 'Bet' || what === 'Call' ? `${what} ${this.fmt(e.to)}` : what, true);
        p!.betEl.dataset.kind = kind;
        this.act3d(e.seat, kind);
        const verb = { Fold: 'folds', Check: 'checks', Call: 'calls', Bet: 'bets', Raise: 'raises to', 'All in': 'is all in for' }[what]!;
        this.news.replaceChildren(`${name} `, h('b', { class: `w-${kind}` }, `${name === 'You' ? verb.replace(/^is /, 'are ').replace(/s( to)?$/, '$1') : verb}${e.amount ? ` ${this.fmt(e.to)}` : ''}`));
        play(e.type === 'fold' ? 'fold' : e.type === 'check' ? 'check' : 'chips');
        this.say.textContent = `${name}: ${what.toLowerCase()}${e.amount ? ` ${this.fmt(e.to)}` : ''}`;
        this.speak(e.seat, e.allIn ? 'allin' : e.type === 'raise' ? 'raise' : e.type === 'fold' ? 'fold' : 'idle');
        break;
      }
      case 'discard':
        badge(p!.note, p!.el, 'none', e.indexes.length ? `Drew ${e.indexes.length}` : 'Stood pat', true);
        this.say.textContent = `${name}: ${p!.note.textContent!.toLowerCase()}`;
        this.news.textContent = `${name} ${e.indexes.length ? `drew ${e.indexes.length}` : 'stood pat'}`;
        break;
      case 'refund':
        p!.chips += e.amount;
        p!.bet -= e.amount;
        break;
      case 'collect':
        for (const [id, q] of this.plates) {
          this.potShown += q.bet;
          q.bet = 0;
          if (!this.g.seats[id]!.folded && !this.g.seats[id]!.allIn) {
            badge(q.note, q.el, 'none', '');
            this.act3d(id, 'none');
          }
        }
        break;
      case 'board':
        play('deal');
        this.say.textContent = `Board: ${e.cards.map(cardLabel).join(', ')}`;
        break;
      case 'show':
        if (this.g.seats[e.seat]!.hole.every((c) => c >= 0)) badge(p!.note, p!.el, 'none', shortHand(describeHand(VARIANTS[this.g.variant], this.g.seats[e.seat]!.hole, this.g.board)));
        break;
      case 'win':
        this.potShown = Math.max(0, this.potShown - e.amount);
        p!.chips += e.amount;
        p!.el.classList.add('winner');
        this.act3d(e.seat, 'win');
        play('win');
        break;
      case 'level': {
        const l = levelAt(e.level);
        toast(`Blinds are now ${l.sb}/${l.bb}`);
        break;
      }
      case 'bust':
        badge(p!.note, p!.el, 'none', `Out, ${ordinal(e.place)}`, true);
        play('bust');
        break;
      default:
    }
    this.paint();
  }

  // --- Game loop -------------------------------------------------------------------------
  protected async loop(): Promise<void> {
    if (this.g.phase === 'done') return void this.handOver();
    if (this.g.phase === 'idle') await this.deal();
    while (!this.dead) {
      const g = this.g;
      if (g.phase === 'done' || g.phase === 'over') return void this.handOver();
      if (g.toAct === g.hero) {
        await this.myTurn();
        return; // the buttons restart the loop
      }
      this.idle();
      const began = performance.now();
      let a: Action;
      try {
        a = await this.app.brain.decide(viewFor(g, g.toAct), this.moods ? toneOf(this.minds[g.toAct]!) : undefined);
      } catch (e) {
        console.error(e);
        a = g.phase === 'draw' ? { type: 'draw', discard: [] } : legal(g).canCheck ? { type: 'check' } : { type: 'fold' };
      }
      if (this.dead) return;
      const think = this.speed() * (420 + Math.random() * 500);
      const left = think - (performance.now() - began);
      if (left > 0) await wait(left);
      if (this.dead) return;
      await this.apply(a);
    }
  }

  protected async deal() {
    this.rushing = false;
    if (this.show) this.show.speed = this.speed();
    this.decisions = [];
    this.lastRecords = [];
    this.lastOdds = null;
    this.bar.set(null);
    this.readout.textContent = '';
    this.coachLine.hidden = true;
    this.controls.replaceChildren();
    if (this.g.mode === 'cash') for (const s of this.g.seats) if (s.bot && s.stack < this.g.startingStack * 0.4) reload(this.g, s.id);
    this.saved.replay = beginReplay(this.g);
    this.saved.records = [];
    const ev = startHand(this.g);
    this.handBb = this.g.stakes.bb;
    this.persist();
    await this.show?.play(ev);
    this.syncText();
  }

  protected async apply(a: Action) {
    const ev = act(this.g, a);
    this.saved.replay?.acts.push(a);
    this.persist();
    await this.show?.play(ev);
    if (this.dead) return;
    this.syncText();
    if (this.g.phase !== 'done' && this.g.phase !== 'over' && this.me.folded) this.bar.set(null);
  }

  protected persist() {
    if (this.g.phase !== 'over' && !this.me.out) void this.keep().catch(() => toast('This game could not be saved. Check your connection.'));
  }

  protected keep() {
    this.app.save = this.saved;
    return this.app.keepGames();
  }
  protected drop() {
    this.app.save = null;
    return this.app.keepGames();
  }

  protected idle() {
    const g = this.g;
    const who = g.seats[g.toAct];
    if (this.me.folded && !this.rushing) {
      if (!this.controls.querySelector('.skip')) this.controls.replaceChildren(h('button', { class: 'btn skip wide', 'data-testid': 'skip', onclick: () => this.rush() }, 'Skip to the result'));
      this.readout.textContent = `${who?.name} to act`;
    } else {
      this.controls.replaceChildren(h('p', { class: 'waiting' }, `${who?.name} is thinking`));
    }
  }
  protected rush() {
    this.rushing = true;
    if (this.show) this.show.speed = 0;
    this.controls.replaceChildren();
  }

  // --- The player's turn -------------------------------------------------------------------
  protected async myTurn() {
    const g = this.g;
    const L = legal(g);
    const view = viewFor(g, g.hero);
    const S = this.app.settings;
    this.askedHint = false;
    // Buttons and comment share one fixed-height slot, so the table never changes size mid-hand.
    this.coachLine.hidden = true;
    this.marked.clear();
    play('turn');
    this.news.replaceChildren(...facing(g, this.fmt));
    this.say.textContent = `Your turn. ${this.news.textContent}`;
    const coach = coachById(this.app.profile.coachId);
    this.pending = { analysis: this.app.brain.analyse(view, g.hero, coach.effort), at: `${g.handNo}.${g.log.length}` };
    this.pending.analysis.catch(() => {});
    if (g.phase === 'draw') this.drawControls();
    else this.betControls(L);
    this.saved.meta.help = Math.max(this.saved.meta.help, standingHelp(S));
    if (S.showWin || S.showPrice || S.showOuts || S.showFinish) {
      this.readout.textContent = 'Working out your odds';
      const key = this.pending.at;
      const o = await this.app.brain.odds(view, g.hero, S.readRanges).catch(() => null);
      if (!o || this.dead || this.pending?.at !== key) return;
      this.lastOdds = o;
      this.showOdds(o);
    }
  }

  protected showOdds(o: Odds) {
    const S = this.app.settings;
    if (S.showWin) this.bar.set(o.equity, 0, S.showPrice ? o.need : 0);
    if (S.panel === 'slim') return this.readout.replaceChildren(h('button', { class: 'link', 'aria-label': 'Your odds in detail', onclick: () => this.oddsSheet() }, `${pct(o.win)} win${S.showPrice && o.need > 0 ? `, need ${pct(o.need)}` : ''}`));
    const bits: (string | Node)[] = [];
    if (S.showWin) bits.push(h('b', null, `${pct(o.win)} win`), o.tie > 0.005 ? `, ${pct(o.tie)} ${VARIANTS[this.g.variant].hiLo ? 'split' : 'tie'}` : '');
    if (S.showPrice && o.need > 0) bits.push(bits.length ? '. ' : '', `Need ${pct(o.need)} to call`);
    if (S.showOuts && o.outs.length) bits.push(bits.length ? '. ' : '', `${o.outs.length} outs`);
    const more = (S.showFinish && o.finish.length) || (S.showOuts && o.outs.length);
    this.readout.replaceChildren(...bits, more ? h('button', { class: 'link', onclick: () => this.oddsSheet() }, 'Details') : '');
  }

  protected oddsSheet() {
    const o = this.lastOdds;
    if (!o) return;
    const S = this.app.settings;
    sheet('Your odds', [
      h('p', null, S.readRanges ? 'Measured against hands that fit how the others have bet. Before the flop, players who have not acted count only when they hold something worth playing.' : 'Measured against random hands.'),
      o.outs.length && S.showOuts ? [h('h3', null, `Cards that put you ahead: ${o.outs.length}`), h('p', { class: 'cards-inline' }, o.outs.map((c) => miniCard(cardToString(c))))] : null,
      o.finish.length && S.showFinish ? [h('h3', null, 'Where your hand ends up'), h('table', { class: 'finish' }, h('tbody', null, o.finish.map((p, i) => ({ p, i })).filter((x) => x.p > 0.004).reverse().map((x) =>
        h('tr', null, h('th', { scope: 'row' }, CATEGORY_NAMES[x.i]!), h('td', null, h('span', { class: 'track' }, h('span', { style: { width: pct(x.p) } }))), h('td', { class: 'num' }, x.p < 0.01 ? '<1%' : pct(x.p))))))] : null,
    ]);
  }

  /** The buttons for whoever acts next. At a real table that can be anyone. */
  protected betControls(L: Legal, who = this.me, into: HTMLElement = this.controls, choose = (a: Action) => this.choose(a)) {
    const g = this.g;
    const v = VARIANTS[g.variant];
    const kids: Node[] = [];
    const mine = who.id === g.hero;
    const tip = mine ? this.suggestion() : null;
    let placed = false;
    let to = L.minTo;
    const verb = g.currentBet === 0 ? 'Bet' : g.currentBet < g.stakes.bb && v.family === 'stud' ? 'Complete to' : 'Raise to';
    const raiseBtn = h('button', { class: 'btn primary', 'data-testid': 'raise', onclick: () => choose({ type: 'raise', to }) });
    let written = '';
    const label = () => {
      // Redrawing the button while a finger is on it would swallow the tap.
      const now = `${verb}${to}`;
      if (now === written) return;
      written = now;
      raiseBtn.replaceChildren(to >= who.bet + who.stack ? 'All in ' : `${verb} `, h('b', null, this.fmt(to)));
    };
    if (L.canRaise) {
      if (!L.fixed && L.maxTo > L.minTo) {
        const unit = Math.max(1, Math.round(g.stakes.bb / 2));
        const range = h('input', { type: 'range', min: String(L.minTo), max: String(L.maxTo), step: '1', value: String(L.minTo), 'aria-label': 'Amount', 'data-testid': 'amount' }) as HTMLInputElement;
        const set = (x: number) => {
          to = Math.max(L.minTo, Math.min(L.maxTo, Math.round(x)));
          range.value = String(to);
          range.setAttribute('aria-valuetext', this.fmt(to));
          label();
        };
        range.addEventListener('input', () => {
          const x = Number(range.value);
          to = x >= L.maxTo - unit / 2 ? L.maxTo : x <= L.minTo + unit / 2 ? L.minTo : Math.round(x / unit) * unit;
          range.setAttribute('aria-valuetext', this.fmt(to));
          label();
        });
        const at = (f: number) => g.currentBet + f * (L.pot + L.toCall);
        if (this.app.settings.panel === 'slim' || g.manual) {
          const box = h('input', { type: 'text', inputmode: g.cents ? 'decimal' : 'numeric', value: this.plain(to), 'aria-label': 'Amount', 'data-testid': 'amount-box' }) as HTMLInputElement;
          const put = (x: number, show = true) => {
            set(x);
            if (show) box.value = this.plain(to);
          };
          box.addEventListener('focus', () => box.select());
          box.addEventListener('input', () => {
            const x = this.parse(box.value);
            if (x) put(x, false);
          });
          box.addEventListener('blur', () => put(to));
          box.addEventListener('keydown', (e) => {
            if (e.key === 'Enter') box.blur();
          });
          const nudge = (d: number) => put(to + d * Math.max(g.stakes.bb, Math.round((L.pot + L.toCall) / 8 / unit) * unit));
          kids.push(h('div', { class: 'presets' }, tip, h('div', { class: 'stepper' }, h('button', { 'aria-label': 'Less', onclick: () => nudge(-1) }, '−'), box, h('button', { 'aria-label': 'More', 'data-testid': 'more', onclick: () => nudge(1) }, '+')),
            h('button', { class: 'chip-btn max', 'data-testid': 'allin', onclick: () => put(L.maxTo) }, 'Max')));
          placed = true;
        }
        const presets: [string, string, number][] = [['½', 'Half pot', at(0.5)], ['¾', 'Three quarters of the pot', at(0.75)], ['Pot', 'Pot', at(1)]];
        const row = placed ? null : h('div', { class: 'presets' }, tip, presets.filter(([, , x]) => x < L.maxTo || v.structure === 'PL').map(([t, name, x]) => h('button', { class: 'chip-btn', 'aria-label': name, onclick: () => set(x) }, t)),
          v.structure === 'NL' ? h('button', { class: 'chip-btn', 'data-testid': 'allin', onclick: () => set(L.maxTo) }, 'All in') : null);
        if (!placed) kids.push(h('div', { class: 'sizer' }, range, row));
        placed = true;
      }
      label();
    }
    if (tip && !placed) kids.push(h('div', { class: 'presets' }, tip));
    const coach = coachById(this.app.profile.coachId);
    kids.push(h('div', { class: 'acts' },
      this.app.settings.hints && (g.manual ? into === this.controls && !this.me.folded : mine && this.pending) ? h('button', { class: 'ask', 'aria-label': `Ask ${coach.name} for a hint`, 'data-testid': 'hint', onclick: () => this.askCoach() }, face(coach.id)) : null,
      L.canCheck ? null : h('button', { class: 'btn', 'data-testid': 'fold', onclick: () => choose({ type: 'fold' }) }, 'Fold'),
      h('button', { class: 'btn call', 'data-testid': 'call', onclick: () => choose({ type: L.canCheck ? 'check' : 'call' }) }, L.canCheck ? 'Check' : [L.toCall >= who.stack ? 'All in ' : 'Call ', h('b', null, this.fmt(L.toCall))]),
      L.canRaise ? raiseBtn : null));
    into.replaceChildren(...kids);
  }

  protected drawControls() {
    const coach = coachById(this.app.profile.coachId);
    const btn = h('button', { class: 'btn primary', 'data-testid': 'draw', onclick: () => this.choose({ type: 'draw', discard: [...this.marked] }) }, 'Stand pat');
    const tip = this.suggestion();
    this.controls.replaceChildren(tip ? h('div', { class: 'presets' }, tip) : '', h('div', { class: 'acts' },
      this.app.settings.hints ? h('button', { class: 'ask', 'aria-label': `Ask ${coach.name} for a hint`, 'data-testid': 'hint', onclick: () => this.askCoach() }, face(coach.id)) : null, btn));
    this.discardButtons();
  }

  /** Real buttons laid over the drawn cards, so swapping works by touch, keyboard and screen reader. */
  protected discardButtons() {
    this.over.querySelectorAll('.pick').forEach((x) => x.remove());
    if (!this.show || this.g.phase !== 'draw' || this.g.toAct !== this.g.hero) return;
    this.show.heroSpots().forEach((p, i) => {
      const b = h('button', { class: 'pick', 'aria-label': `Swap ${cardLabel(this.me.hole[i]!)}`, 'aria-pressed': String(this.marked.has(i)), 'data-testid': `card-${i}`, onclick: () => {
        if (this.marked.has(i)) this.marked.delete(i);
        else this.marked.add(i);
        b.setAttribute('aria-pressed', String(this.marked.has(i)));
        this.show!.markDiscards(this.g.hero, this.marked);
        const btn = this.controls.querySelector('[data-testid=draw]')!;
        btn.textContent = this.marked.size ? `Swap ${this.marked.size}` : 'Stand pat';
      } });
      b.style.transform = `translate(${p.x}px, ${p.y}px) translate(-50%, -50%)`;
      this.over.append(b);
    });
  }

  protected askCoach() {
    const p = this.pending;
    if (!p) return;
    // Reading the reasons is free when the pick is already on screen.
    if (!this.askedHint && !this.app.settings.suggest) {
      this.askedHint = true;
      this.saved.meta.hints++;
    }
    hintSheet(this.app, p.analysis, { variant: this.g.variant, bb: this.handBb || this.g.stakes.bb, turn: this.g.log.length + this.g.handNo, fmt: this.fmt, play: (a) => this.choose(a) });
  }

  /** The coach's pick as a button beside the bet sizes: one tap plays it. */
  protected suggestion(): HTMLButtonElement | null {
    const p = this.pending;
    if (!this.app.settings.suggest || !p) return null;
    const coach = coachById(this.app.profile.coachId);
    const first = coach.name.split(' ')[0]!;
    const text = h('span', null, 'Thinking');
    const b = h('button', { class: 'tip', disabled: true, 'data-testid': 'suggest' }, face(coach.id, ''), text);
    p.analysis.then((a) => {
      const best = a.lines[a.best]!;
      const say = best.action.type === 'draw' && best.action.discard!.length ? `Swap ${best.action.discard!.length}` : dress(best.label, this.fmt, false);
      text.textContent = say;
      b.disabled = false;
      b.setAttribute('aria-label', `Play what ${first} suggests: ${dress(best.label, this.fmt, false)}`);
      b.onclick = () => this.choose(best.action);
    }, () => b.remove());
    return b;
  }

  protected choose(a: Action) {
    const p = this.pending;
    const g = this.g;
    if (!p || g.toAct !== g.hero || (g.phase !== 'bet' && g.phase !== 'draw') || p.at !== `${g.handNo}.${g.log.length}`) return;
    this.pending = null;
    this.saved.meta.decisions++;
    const bb = this.handBb || g.stakes.bb;
    const coach = coachById(this.app.profile.coachId);
    const turn = g.log.length;
    const n = this.saved.replay?.acts.length;
    const records = (this.saved.records ??= []);
    this.controls.replaceChildren();
    this.over.querySelectorAll('.pick').forEach((x) => x.remove());
    this.decisions.push(p.analysis.then((x) => {
      const rec = this.g.cents ? inMoney(gradeDecision(x, a, bb, n), this.fmt) : gradeDecision(x, a, bb, n);
      records.push(rec);
      if (this.app.settings.coachTalk && !this.dead && !this.pending) {
        this.coachLine.hidden = false;
        this.coachLine.replaceChildren(gradeMark(rec.grade), ` ${reaction(coach, judge(x, a), x, turn, this.fmt)}`);
      }
    }).catch(() => {}));
    void this.apply(a).then(() => this.loop()).catch((e) => {
      console.error(e);
      toast('That move is not allowed here.');
      void this.loop();
    });
  }

  // --- After the hand ------------------------------------------------------------------------
  protected async handOver(): Promise<void> {
    const g = this.g;
    this.over.querySelectorAll('.pick').forEach((x) => x.remove());
    this.bar.set(null);
    const text = resultText(g);
    this.news.textContent = text;
    this.readout.textContent = '';
    this.say.textContent = text;
    if (this.app.settings.revealFolded) for (const s of g.seats) if (s.id !== g.hero && s.total > 0 && s.folded) this.show?.reveal(s.id, s.hole);
    await Promise.all(this.decisions);
    const records = this.saved.records ?? [];
    if (this.dead) return;
    if (this.saved.closed !== g.handNo) {
      this.saved.closed = g.handNo;
      const row = closeHand(this.saved, records, this.handBb || g.stakes.bb);
      void this.app.api.addHand(row).catch(() => toast('This hand could not be saved.'));
      this.react();
    }
    this.lastRecords = records;
    this.persist();
    if (g.phase === 'over' || this.me.out) return void this.finish();
    const buttons: Node[] = [];
    const next = () => {
      this.controls.replaceChildren();
      void this.deal().then(() => this.loop());
    };
    if (this.me.stack === 0) {
      buttons.push(h('button', { class: 'btn', onclick: () => void this.finish() }, 'Leave the table'), h('button', { class: 'btn primary', 'data-testid': 'rebuy', onclick: () => {
        reload(g, g.hero);
        this.syncText();
        next();
      } }, `Buy in again for ${this.fmt(g.startingStack)}`));
    } else {
      if (this.lastRecords.length) buttons.push(h('button', { class: 'btn', 'data-testid': 'review', onclick: () => sheet('Hand review', [this.saved.replay ? h('button', { class: 'btn primary', 'data-testid': 'replay', onclick: () => this.app.go(`review/${this.saved.meta.id}/${g.handNo}`) }, 'Replay on the table') : null, handReview(this.lastRecords, this.me.hole.filter((c) => c >= 0).map(cardToString).join(' '), text)]) }, 'Review hand'));
      if (g.mode === 'cash' && this.me.stack < g.startingStack) buttons.push(h('button', { class: 'btn', onclick: () => {
        toast(`Added ${this.fmt(reload(g, g.hero))}`);
        this.syncText();
        void this.handOver();
      } }, 'Top up'));
      buttons.push(h('button', { class: 'btn primary', 'data-testid': 'next', onclick: next }, 'Next hand'));
      if (this.app.settings.autoDeal) {
        const no = g.handNo;
        void wait(this.app.settings.pace === 'instant' ? 700 : 2400).then(() => {
          if (!this.dead && this.g.handNo === no && !document.querySelector('dialog[open]') && this.controls.querySelector('[data-testid=next]')) next();
        });
      }
    }
    this.controls.replaceChildren(h('div', { class: 'acts' }, buttons));
  }

  protected async finish() {
    const end = closeGame(this.saved, this.app.profile);
    await this.app.api.addSession(end.session);
    await this.app.patch(end.profile);
    await this.drop();
    const gained = this.app.settings.moods ? growAll(this.app, this.saved, end.session.accuracy) : 0;
    this.app.sessions.unshift({ ...end.session, userId: this.app.me.id });
    this.destroy();
    this.el.replaceWith(endingScreen(this.app, this.saved, end, gained));
  }

  /** Hands that count towards a result. */
  protected get played() {
    return this.saved.meta.hands;
  }
  protected leave() {
    const g = this.g;
    const cash = g.mode === 'cash';
    const between = g.phase === 'done' || g.phase === 'idle';
    const s = sheet('Leave the table?', [
      h('p', null, 'Your game is saved after every move. Come back to it from the Play screen whenever you like.'),
      h('div', { class: 'stack-btns' },
        h('button', { class: 'btn primary', 'data-testid': 'save-leave', onclick: () => {
          s.close();
          this.destroy();
          this.app.go('play');
        } }, 'Save and leave'),
        h('button', { class: 'btn', 'data-testid': 'end-game', onclick: async () => {
          s.close();
          if (cash && !between) return toast('Finish this hand first, then cash out.');
          if (!this.played) {
            await this.drop();
            this.destroy();
            return this.app.go('play');
          }
          if (cash || (await confirmSheet('Give up this tournament?', 'You finish behind everyone still playing, and your rating changes to match.', 'Give up'))) await this.finish();
        } }, cash ? 'Cash out and finish' : 'Give up')),
    ]);
  }

  protected menuTop(): HTMLElement | null {
    return null;
  }
  protected menu() {
    const v = VARIANTS[this.g.variant];
    const { deck, cardSize, design } = this.app.settings;
    sheet('Table', [this.menuTop(), h('h3', null, `How ${v.name} works`), h('ul', { class: 'rules' }, v.rules.map((r) => h('li', null, r))), settingsForm(this.app, true)], {
      onClose: () => {
        const S = this.app.settings;
        setSound(S.sound);
        if (this.show) {
          this.show.speed = this.speed();
          this.show.stage.setBack(S.back);
        }
        this.paintPanel();
        if (design !== S.design) {
          this.look.design = S.design;
          roomStyle(this.el, S.design);
        }
        if (deck !== S.deck) void this.rebuild();
        else if (this.show && (design !== S.design || cardSize !== S.cardSize)) {
          this.show.stage.setDesign(this.look.design);
          this.show.stage.setCardSize(S.cardSize);
          this.resize(true);
        }
        this.paintMoods();
        this.syncText();
        if (this.g.toAct === this.g.hero && this.g.phase === 'bet') {
          this.betControls(legal(this.g));
          if (this.lastOdds) this.showOdds(this.lastOdds);
          if (!S.showWin) this.bar.set(null);
        }
      },
    });
  }

  destroy() {
    this.dead = true;
    this.observer.disconnect();
    this.show?.destroy();
    this.show = null;
  }
}

/** Amounts at a real table are kept in cents, so write them out before they are stored. */
const inMoney = (d: DecisionRecord, fmt: (n: number) => string): DecisionRecord => {
  const say = (x: string) => dress(x, fmt);
  return { ...d, did: say(d.did), best: say(d.best), chose: d.chose && say(d.chose), lines: d.lines?.map((l) => ({ ...l, label: say(l.label) })) };
};

export const ordinal = (n: number) => `${n}${n === 1 ? 'st' : n === 2 ? 'nd' : n === 3 ? 'rd' : 'th'}`;

const shortHand = (s: string) => s.replace(/^Three of a kind|^Three /, 'Trip ').replace('Four ', 'Quad ').replace(/ and /, ' & ');

export function miniCard(s: string) {
  const c = RANKS.indexOf(s[0]!) * 4 + 'cdhs'.indexOf(s[1]!);
  return h('span', { class: `mini s${suitOf(c)}`, role: 'img', 'aria-label': cardLabel(c) }, s[0] === 'T' ? '10' : s[0]!, SUIT_GLYPHS[suitOf(c)]!);
}
