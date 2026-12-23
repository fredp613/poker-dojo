import type { App } from '../app/app';
import { closeHouse, type HouseEnding, type HouseSave, houseRow, keepHouse } from '../app/house';
import { characterOf, keepCharacters, whim } from '../app/minds';
import { PACE } from '../app/settings';
import { cardLabel } from '../core/cards';
import { advise, type HouseAdvice, type HouseMark, markBets, markInsurance, markPlay, type Move, MOVE_NAME, pickVoice } from '../core/casino/advice';
import * as bac from '../core/casino/baccarat';
import * as bj from '../core/casino/blackjack';
import { DEALERS, houseCoach } from '../core/casino/coaches';
import * as craps from '../core/casino/craps';
import { HOUSE_INFO, levelOf } from '../core/casino/levels';
import { bet, lift, nameOf, open, outcomeOf, repeat, whyNot } from '../core/casino/play';
import { ask } from '../core/casino/questions';
import { insuresFor, placeFor, playFor, specialOf } from '../core/casino/regulars';
import * as rl from '../core/casino/roulette';
import { cents, staked } from '../core/casino/types';
import { afterHand, FLAT, type Mind, newMind, tableTalk, toneOf } from '../core/mind';
import { chatty, type Cue, line } from '../core/talk';
import type { HouseStage, Place } from '../table/house3d';
import type { Signal } from '../table/looks';
import { confirmSheet, face, h, icon, sheet, toast } from './dom';
import { baccaratBoard, blackjackBoard, type Board, crapsBoard, rouletteBoard } from './house-boards';
import { lookSheet, roomStyle } from './look';
import { MOOD_INFO, moodMark, playerSheet } from './player-sheet';
import { progressBar } from './progress';
import { rack } from './rack';
import { gradeMark } from './review';
import { settingsForm } from './settings';
import { play as sound, setSound } from './sound';
import type { Look } from './stage';
import { houseEndingScreen } from './house-ending';

const usd = (x: number) => `${x < 0 ? '-' : ''}$${Math.abs(x).toLocaleString('en-CA', { minimumFractionDigits: x % 1 ? 2 : 0, maximumFractionDigits: 2 })}`;
const pct = (x: number) => `${Math.round(x * 100)}%`;
const wait = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));
const chipsFor = (min: number) => (min <= 5 ? [1, 5, 25, 100] : min <= 15 ? [5, 25, 100, 500] : [25, 100, 500, 1000]);

export class HouseScreen {
  readonly el: HTMLElement;
  private felt = h('div', { class: 'felt' });
  private over = h('div', { class: 'overlay' });
  private news = h('p', { class: 'news', 'data-testid': 'news' });
  private say = h('p', { class: 'sr', 'aria-live': 'polite', 'data-testid': 'say' });
  private bar = rack('Your chance of winning');
  private readout = h('p', { class: 'readout', 'data-testid': 'readout' });
  private me = h('div', { class: 'me' });
  private coachLine = h('p', { class: 'coach-line', hidden: true });
  private controls = h('div', { class: 'controls', 'data-testid': 'controls' });
  private dock: HTMLElement;
  private board: Board;
  private moodBtn = h('button', { class: 'my-mood', 'data-testid': 'my-mood', 'aria-haspopup': 'dialog', onclick: () => this.meet(0) });
  private panelBtn = h('button', { class: 'round', 'data-testid': 'panel', onclick: () => this.flipPanel() });
  private plates = new Map<number, { el: HTMLElement; bank: HTMLElement; mood: HTMLElement; note: HTMLElement }>();
  private dealer: HTMLElement;
  private stage: HouseStage | null = null;
  private look: Look;
  private chip: number;
  private undo: [string, number][][] = [];
  private busy = false;
  private dead = false;
  private keys: string[][][] = [];
  private dealerKeys: string[] = [];
  private nextKey = 0;
  private asked = false;
  private hinted = false;
  private quietUntil = 0;
  private recentTalk: string[] = [];
  private observer = new ResizeObserver(() => this.resize());
  private size = '';

  constructor(private app: App, private saved: HouseSave) {
    const g = this.g;
    const l = levelOf(g.game, g.level);
    const info = HOUSE_INFO[g.game];
    this.look = saved.look ?? { view: app.settings.view, design: app.settings.design };
    this.chip = chipsFor(g.min).find((c) => c >= g.min) ?? g.min;
    const place = (spots: [string, number][]) => this.place(spots);
    this.board = g.game === 'roulette' ? rouletteBoard(g, place) : g.game === 'craps' ? crapsBoard(place) : g.game === 'baccarat' ? baccaratBoard(g, place) : blackjackBoard(place);
    this.dock = h('section', { class: 'dock house-dock', 'aria-label': 'Your turn' }, this.news, h('div', { class: 'odds' }, this.bar.el, this.readout), this.me, h('div', { class: 'slot' }, this.coachLine, this.controls), this.say);
    this.dealer = h('div', { class: 'plate dealer', 'data-testid': 'dealer' }, face(DEALERS[g.game].id), h('span', { class: 'who' }, h('span', { class: 'name' }, DEALERS[g.game].name), h('span', { class: 'stack' }, g.game === 'roulette' ? 'Croupier' : g.game === 'craps' ? 'Stick' : 'Dealer')));
    this.el = h('main', { class: `table-screen house ${g.game}` },
      h('header', { class: 'tbar' },
        h('button', { class: 'round', 'aria-label': 'Leave the table', 'data-testid': 'leave', onclick: () => this.leave() }, icon('back')),
        h('div', { class: 'tinfo' }, h('strong', null, info.name), h('span', { 'data-testid': 'level' }, `${l.name}, ${usd(g.min)}–${usd(g.max)}`)),
        h('button', { class: 'pill', 'data-testid': 'view', onclick: () => this.pickLook() }, 'View'), this.panelBtn,
        h('button', { class: 'round', 'aria-label': 'Table settings and rules', 'data-testid': 'menu', onclick: () => this.menu() }, icon('more'))),
      this.felt, this.board.el, this.dock);
    this.felt.append(this.over);
    this.over.append(this.dealer);
    for (const s of g.seats.slice(1)) {
      const bank = h('span', { class: 'stack' });
      const mood = h('span', { class: 'mood-at' });
      const note = h('span', { class: 'note' });
      const el = h('button', { class: `plate npc-plate n${s.id}`, 'data-testid': `seat-${s.id}`, 'aria-haspopup': 'dialog', onclick: () => this.meet(s.id) }, face(s.avatar), h('span', { class: 'who' }, h('span', { class: 'name' }, s.name, mood), bank), note);
      this.over.append(el);
      this.plates.set(s.id, { el, bank, mood, note });
    }
    setSound(app.settings.sound);
    this.paintPanel();
  }

  private get g() {
    return this.saved.g;
  }
  private get hero() {
    return this.g.seats[0]!;
  }
  private get minds(): Mind[] {
    const s = this.saved;
    if (!s.minds || s.minds.length !== s.g.seats.length) s.minds = s.g.seats.map((x) => newMind(characterOf(this.app, x.avatar), whim));
    return s.minds;
  }
  private tone(i: number) {
    return this.app.settings.moods ? toneOf(this.minds[i]!) : FLAT;
  }
  private get coach() {
    return houseCoach(this.g.game, houseRow(this.app, this.g.game).coachId);
  }
  private pace() {
    return matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : PACE[this.app.settings.pace];
  }
  private beat = (ms: number) => (this.pace() ? wait(ms * this.pace()) : Promise.resolve());

  async start() {
    await this.mount();
    this.observer.observe(this.felt);
    if (this.dead) return;
    const g = this.g;
    if (g.phase === 'done') open(g);
    if (g.phase === 'bet') this.betting(true);
    else void this.resumeHand();
  }

  private async mount() {
    roomStyle(this.el, this.look.design);
    const bar = progressBar('Setting up the table');
    this.felt.append(bar.el);
    let share = 0.04;
    const creep = setInterval(() => bar.set((share += (0.5 - share) * 0.09)), 90);
    try {
      const g = this.g;
      const { createHouse3D } = await import('../table/house3d');
      clearInterval(creep);
      const S = this.app.settings;
      const words = g.game === 'blackjack' ? [`Blackjack pays ${g.rules.natural === 1.5 ? '3 to 2' : '6 to 5'}`, `Dealer ${g.rules.h17 ? 'draws on soft 17' : 'stands on all 17s'}. Insurance pays 2 to 1`] : g.game === 'baccarat' ? [`Tie pays ${g.rules.tie} to 1`] : [];
      const st = await createHouse3D({ game: g.game, deck: S.deck, view: this.look.view, design: this.look.design, cardSize: S.cardSize, dealer: DEALERS[g.game].id, ring: g.game === 'roulette' ? rl.WHEELS[g.wheel] : [], words, progress: (x) => bar.set(0.5 + x * 0.42, 'Bringing the chips') });
      if (this.dead) return st.destroy();
      this.stage = st;
      st.speed = this.pace();
      st.setBack(S.back);
      st.canvas.setAttribute('aria-hidden', 'true');
      this.felt.prepend(st.canvas);
      st.seat(g.seats.map((s) => (s.out ? null : s.avatar)));
      if (g.game === 'craps') st.point(g.point);
      this.resize(true);
    } catch (e) {
      console.error(e);
      this.felt.prepend(h('p', { class: 'problem' }, 'The table could not be drawn. Check that WebGL is on in your browser and that you are online for the first load.'));
    } finally {
      clearInterval(creep);
      bar.el.remove();
    }
  }

  private resize(force = false) {
    const r = this.felt.getBoundingClientRect();
    const size = `${Math.round(r.width)}x${Math.round(r.height)}`;
    if (!this.stage || r.width < 10 || (size === this.size && !force)) return;
    this.size = size;
    this.stage.resize(r.width, r.height);
    this.layout();
  }
  private layout() {
    const st = this.stage;
    if (!st) return;
    this.felt.dataset.view = this.look.view;
    this.felt.classList.toggle('people', st.people);
    const W = this.felt.clientWidth;
    // Keep the name plates in order but never on top of each other.
    const all = [{ el: this.dealer, a: st.dealer(), x: 0, w: 0 }, ...[...this.plates].map(([i, p]) => ({ el: p.el, a: st.plate(i), x: 0, w: 0 }))].sort((a, b) => a.a.x - b.a.x);
    for (const p of all) p.w = p.el.offsetWidth + 5;
    let left = 2;
    for (const p of all) {
      p.x = Math.max(left + p.w / 2, p.a.x);
      left = p.x + p.w / 2;
    }
    let right = W - 2;
    for (const p of [...all].reverse()) {
      p.x = Math.min(right - p.w / 2, p.x);
      right = p.x - p.w / 2;
    }
    const top = Math.min(...all.map((p) => p.a.y));
    const pin = (el: HTMLElement, a: { x: number; y: number }) => {
      const x = a.x;
      el.dataset.side = x < 58 ? 'left' : x > W - 58 ? 'right' : '';
      el.style.transform = `translate(${x}px, ${Math.max(st.people ? 66 : 28, a.y)}px) translate(-50%, ${st.people ? '-100%' : '-50%'})`;
    };
    for (const p of all) pin(p.el, { x: p.x, y: st.people ? p.a.y : top });
    this.paintMoods();
    this.totals();
  }

  // --- Painting ---------------------------------------------------------------------------------
  private paint() {
    const g = this.g;
    const s = this.hero;
    this.me.replaceChildren(h('span', { class: 'made', 'data-testid': 'made' }, staked(s) ? `On the table ${usd(staked(s))}` : ''), this.moodBtn, h('span', { class: 'stack', 'data-testid': 'my-stack' }, usd(s.bank)));
    for (const [i, p] of this.plates) {
      const x = g.seats[i]!;
      p.bank.textContent = x.out ? 'Watching' : usd(x.bank);
      p.el.classList.toggle('out', x.out);
    }
    this.board.paint(g);
    for (const x of g.seats) this.stage?.stake(x.id, staked(x), g.min / 5);
  }
  private note(i: number, text: string, kind: 'raise' | 'check' | 'fold' | '' = '') {
    const p = this.plates.get(i);
    if (!p) return;
    p.note.className = `note ${kind}`;
    p.note.textContent = text;
  }
  private paintMoods() {
    const on = this.app.settings.moods;
    for (const s of this.g.seats) {
      const m = this.minds[s.id]!;
      if (s.id) {
        this.plates.get(s.id)!.mood.replaceChildren(...(on && !s.out ? [moodMark(m.mood)] : []));
        this.stage?.mood(s.id, on ? m.mood : null);
      }
    }
    this.moodBtn.hidden = !on;
    this.moodBtn.replaceChildren(moodMark(this.minds[0]!.mood), MOOD_INFO[this.minds[0]!.mood].name);
    this.moodBtn.setAttribute('aria-label', `You look ${MOOD_INFO[this.minds[0]!.mood].name.toLowerCase()}. Open your card`);
  }
  /** Hand totals over the cards. */
  private totals() {
    this.over.querySelectorAll('.tot').forEach((x) => x.remove());
    const g = this.g;
    const st = this.stage;
    if (!st) return;
    const add = (hand: string, text: string, cls = '', hands = 1) => {
      const p = st.spot(hand, hands);
      this.over.append(h('span', { class: `tot ${cls}`, 'data-testid': `total-${hand}`, style: { transform: `translate(${p.x}px, ${p.y}px) translate(-50%, 0)` } }, text));
    };
    if (g.game === 'blackjack' && this.dealerKeys.length) {
      const shown = g.phase === 'dealer' || g.phase === 'done' || g.phase === 'bet' ? g.dealer.slice(0, this.dealerKeys.length) : g.dealer.slice(0, 1);
      if (shown.length) add('dealer', bj.totalText(shown), 'dealer');
      g.hands.forEach((hs, s) => hs.forEach((x, i) => {
        const cs = x.cards.slice(0, this.keys[s]?.[i]?.length ?? 0);
        if (cs.length > 1) add(`${s}.${i}`, `${bj.totalText(cs)}${x.gave ? ', gave up' : ''}`, `${s ? 'small' : ''} ${g.phase === 'play' && g.turn.seat === s && g.turn.hand === i ? 'now' : ''} ${bj.count(cs).total > 21 ? 'bust' : ''}`, hs.length);
      }));
    }
    if (g.game === 'baccarat' && this.dealerKeys.length) for (const k of ['player', 'banker'] as const) {
      const n = this.dealerKeys.filter((x) => x.startsWith(k)).length;
      if (n) add(k, String(bac.total(g[k].slice(0, n))), g.phase === 'done' && !this.busy && g.winner === k ? 'won' : '');
    }
  }

  // --- Betting --------------------------------------------------------------------------------------
  private betting(first = false) {
    const g = this.g;
    if (this.dead) return;
    this.busy = false;
    this.asked = this.hinted = false;
    this.undo = [];
    if (!first) this.saved.fresh = {};
    this.saved.fresh ??= {};
    // The others get their bets in while you think.
    const waiting = g.seats.slice(1).every((s) => !Object.keys(s.bets).length) || g.game === 'craps';
    if (waiting) for (const s of g.seats.slice(1)) placeFor(g, s.id, this.tone(s.id), whim);
    this.el.classList.remove('playing');
    if (g.game === 'craps') this.stage?.point(g.point);
    if (first) this.headline(g.game === 'craps' ? this.crapsLine() : g.round ? 'Place your bets.' : 'Welcome. Place your bets.');
    this.paint();
    this.layout();
    this.persist();
    this.betControls();
  }
  private crapsLine() {
    const g = this.g as craps.CrapsState;
    const who = g.shooter === 0 ? 'You have the dice.' : `${g.seats[g.shooter]!.name} has the dice.`;
    return g.point ? `The point is ${g.point}. ${who}` : `First roll. ${who}`;
  }
  private headline(...parts: (string | Node)[]) {
    this.news.replaceChildren(...parts);
    this.say.textContent = this.news.textContent;
  }

  private place(spots: [string, number][], amount?: number) {
    const g = this.g;
    if (this.busy || g.phase !== 'bet') return;
    const done: [string, number][] = [];
    for (const [spot0, k] of spots) {
      let spot = spot0;
      if (g.game === 'craps' && spot === 'odds' && this.hero.bets.dpass && !this.hero.bets.pass) spot = 'lay';
      let x = amount ?? this.chip * k;
      if (amount === undefined) {
        // Place bets on 6 and 8 pay 7 to 6, so they go in sixes.
        if (/^p[68]$/.test(spot)) x = Math.max(6, Math.round(x / 6) * 6 || 6);
        else if (/^p\d/.test(spot)) x = Math.max(5, Math.round(x / 5) * 5);
        if (g.game === 'craps' && spot === 'odds' && g.point) {
          const room = (this.hero.bets.pass ?? 0) * craps.maxOdds(g.rules, g.point) - (this.hero.bets.odds ?? 0);
          if (room > 0) x = Math.min(x, room);
        }
      }
      if (!bet(g, 0, spot, x)) {
        toast(whyNot(g, 0, spot, x));
        break;
      }
      done.push([spot, x]);
      this.saved.fresh![spot] = (this.saved.fresh![spot] ?? 0) + x;
    }
    if (!done.length) return;
    this.undo.push(done);
    sound('chips');
    this.paint();
    this.persist();
    this.betControls();
  }
  private takeBack(all: boolean) {
    const g = this.g;
    const fresh = this.saved.fresh!;
    if (all) {
      for (const k of Object.keys(this.hero.bets)) if (lift(g, 0, k)) delete fresh[k];
      this.undo = [];
    } else {
      for (const [spot, x] of this.undo.pop() ?? []) {
        const left = cents((this.hero.bets[spot] ?? 0) - x);
        this.hero.bank = cents(this.hero.bank + x);
        if (left > 0) this.hero.bets[spot] = left;
        else delete this.hero.bets[spot];
        fresh[spot] = cents((fresh[spot] ?? 0) - x);
        if (fresh[spot]! <= 0) delete fresh[spot];
      }
    }
    this.paint();
    this.persist();
    this.betControls();
  }

  private betControls() {
    const g = this.g;
    const s = this.hero;
    const S = this.app.settings;
    this.odds();
    if (s.bank < 1 && !staked(s)) return this.broke();
    const verb = HOUSE_INFO[g.game].verb;
    const mine = staked(s);
    const canRepeat = !mine && Object.keys(s.last).some((k) => !/^d?come\d/.test(k)) && g.game !== 'craps';
    const chips = h('div', { class: 'tray', role: 'radiogroup', 'aria-label': 'Chip to bet with' }, chipsFor(g.min).map((c, i) => h('button', { class: `token t${i}`, role: 'radio', 'aria-checked': String(c === this.chip), 'aria-label': usd(c), 'data-testid': `chip-${c}`, onclick: () => {
      this.chip = c;
      this.betControls();
    } }, String(c))));
    const a = S.suggest || S.hints ? advise(g) : null;
    const go = h('button', { class: 'btn primary', 'data-testid': 'go', onclick: () => void this.go() }, g.game === 'craps' && g.shooter ? 'Next roll' : verb);
    this.controls.replaceChildren(
      h('div', { class: 'presets' }, S.suggest && a && !(a.move.t === 'bet' && !a.move.bets.length) && (g.game === 'craps' || !mine) ? this.tip(a) : null,
        canRepeat ? h('button', { class: 'chip-btn', 'data-testid': 'repeat', onclick: () => {
          if (!repeat(g, 0)) return toast('You do not have enough to repeat that');
          this.saved.fresh = { ...s.bets };
          sound('chips');
          this.paint();
          this.persist();
          this.betControls();
        } }, 'Repeat') : null,
        h('button', { class: 'chip-btn', 'data-testid': 'undo', disabled: !this.undo.length, onclick: () => this.takeBack(false) }, 'Undo'),
        h('button', { class: 'chip-btn', 'data-testid': 'clear', disabled: !mine, onclick: () => this.takeBack(true) }, 'Clear')),
      h('div', { class: 'acts' }, this.askBtn(), chips, go));
  }
  private askBtn() {
    return this.app.settings.hints ? h('button', { class: 'ask', 'aria-label': `Ask ${this.coach.name} for advice`, 'data-testid': 'hint', onclick: () => this.advice() }, face(this.coach.id)) : null;
  }
  private tip(a: HouseAdvice) {
    return h('button', { class: 'tip', 'data-testid': 'suggest', 'aria-label': `Do what ${this.coach.name.split(' ')[0]} suggests: ${a.label}`, onclick: () => {
      this.hinted = true;
      this.perform(a.move);
    } }, face(this.coach.id, ''), h('span', null, a.label));
  }
  private perform(m: Move) {
    if (m.t === 'bet') {
      if (!m.bets.length) return void this.go();
      for (const [spot, x] of m.bets) this.place([[spot, 1]], x);
    } else if (m.t === 'play') void this.act(m.m);
    else void this.insure(m.yes);
  }

  /** How likely the current bets are to pay. */
  private odds() {
    const g = this.g;
    const S = this.app.settings;
    const mine = this.hero.bets;
    let p: number | null = null;
    let text = '';
    if (g.game === 'roulette' && staked(this.hero)) {
      p = rl.chanceAhead(mine, g.wheel);
      text = `${pct(p)} to come out ahead. Average cost ${usd(cents(Object.entries(mine).reduce((a, [k, x]) => a + x * rl.edge(k, g.wheel), 0)))}`;
    } else if (g.game === 'craps' && staked(this.hero)) {
      const n = craps.nextRoll(mine, g.point, g.rules);
      p = n.win;
      text = `Next roll: ${pct(n.win)} pays, ${pct(n.lose)} costs`;
    } else if (g.game === 'baccarat' && staked(this.hero)) {
      const o = bac.odds(g.rules.decks);
      const net = (w: 'player' | 'banker' | 'tie') => Object.entries(mine).reduce((a, [k, x]) => a + bac.pay(k as bac.BacSpot, x, w, 7, { p: false, b: false }, g.rules) - x, 0);
      p = (['player', 'banker', 'tie'] as const).reduce((a, w) => a + (net(w) > 0 ? o[w] : 0), 0);
      text = `${pct(p)} to come out ahead`;
    } else if (g.game === 'blackjack' && g.phase === 'play' && g.turn.seat === 0) {
      const L = bj.lines(g);
      const book = new bj.Book(g.rules, bj.mixOf(g.rules, bj.visible(g)));
      const c = bj.count(g.hands[0]![g.turn.hand]!.cards);
      p = Math.max(0, Math.min(1, (Math.min(1, L[0]!.ev) + 1) / 2));
      text = `Dealer busts ${pct(book.dealer(bj.value(g.dealer[0]!))[5]!)}. You bust ${pct(book.bust(c.total, c.soft))} on one more card`;
    }
    if (!S.showWin) p = null;
    this.bar.set(p);
    this.readout.textContent = S.showWin ? text : '';
  }

  private broke() {
    const g = this.g;
    const buy = g.min * 100;
    this.headline('You are out of chips.');
    this.controls.replaceChildren(h('div', { class: 'acts' }, h('button', { class: 'btn', 'data-testid': 'finish', onclick: () => void this.finish() }, 'Leave the table'), h('button', { class: 'btn primary', 'data-testid': 'rebuy', onclick: () => {
      this.hero.bank += buy;
      this.hero.bought += buy;
      this.hero.out = false;
      this.betting();
    } }, `Buy in again for ${usd(buy)}`)));
  }

  // --- A round ------------------------------------------------------------------------------------------
  private async go() {
    const g = this.g;
    if (this.busy || g.phase !== 'bet') return;
    const mine = staked(this.hero);
    if (mine && mine < g.min && g.game !== 'craps') return toast(`The smallest bet at this table is ${usd(g.min)}`);
    if (g.game === 'blackjack' && !mine && g.seats.slice(1).every((s) => !staked(s))) return toast('Place a bet to be dealt in');
    this.busy = true;
    this.coachLine.hidden = true;
    const m = markBets(g, this.saved.fresh ?? {});
    if (m) this.mark(m, m.grade !== 'best' && m.grade !== 'good');
    this.controls.replaceChildren(h('p', { class: 'waiting' }, g.game === 'roulette' ? 'No more bets' : g.game === 'craps' ? 'Dice are out' : 'Dealing'));
    this.undo = [];
    if (this.stage) this.stage.speed = this.pace();
    if (g.game === 'roulette') await this.spin(g);
    else if (g.game === 'craps') await this.throwDice(g);
    else if (g.game === 'baccarat') await this.coup(g);
    else await this.dealIn(g);
  }

  private async spin(g: rl.RouletteState) {
    const n = rl.spin(g);
    this.persist();
    this.el.classList.add('away');
    this.headline('The ball is rolling.');
    await this.beat(60);
    this.resize();
    sound('spin');
    await this.stage?.spin(n);
    this.el.classList.remove('away');
    if (this.dead) return;
    this.resize();
    const c = rl.colourOf(n);
    await this.payOut([h('b', { class: `ball ${c}` }, rl.pocketName(n)), ` ${c === 'green' ? 'Zero. ' : `${c[0]!.toUpperCase()}${c.slice(1)}, ${n % 2 ? 'odd' : 'even'}. `}`]);
  }

  private async throwDice(g: craps.CrapsState) {
    const was = g.point;
    const by = g.shooter;
    const r = craps.roll(g);
    this.persist();
    sound('dice');
    if (by) this.stage?.signal(by, 'raise');
    await this.stage?.roll(g.dice[0], g.dice[1], by);
    if (this.dead) return;
    const t = r.total;
    const who = by === 0 ? 'You roll' : `${g.seats[by]!.name} rolls`;
    const what = r.made ? 'Point made!' : r.out ? 'Seven out.' : was === null ? (t === 7 || t === 11 ? 'A first-roll winner.' : t === 2 || t === 3 || t === 12 ? 'Craps.' : `The point is ${t}.`) : '';
    this.stage?.point(g.point);
    await this.payOut([`${who} `, h('b', { class: r.made ? 'w-raise' : r.out ? 'w-allin' : '' }, String(t)), g.dice[0] === g.dice[1] && [4, 6, 8, 10].includes(t) ? ', the hard way. ' : '. ', what && `${what} `]);
  }

  private async coup(g: bac.BacState) {
    await this.sweep();
    bac.deal(g);
    this.persist();
    const put = async (who: 'player' | 'banker', i: number) => {
      const key = `${who}${this.nextKey++}`;
      this.dealerKeys.push(key);
      sound('deal');
      if (i === 2) await this.stage?.arrange(this.dealerKeys.filter((k) => k.startsWith(who)).slice(0, 2).map((k, j) => [k, { hand: who, index: j, count: 3 }]));
      await this.stage?.deal(key, g[who][i]!, { hand: who, index: i, count: Math.max(2, i + 1) });
      this.totals();
    };
    for (const [w, i] of [['player', 0], ['banker', 0], ['player', 1], ['banker', 1]] as const) await put(w, i);
    await this.beat(350);
    if (g.player.length > 2) {
      this.headline('Player draws.');
      await put('player', 2);
      await this.beat(350);
    }
    if (g.banker.length > 2) {
      this.headline('Banker draws.');
      await put('banker', 2);
      await this.beat(300);
    }
    if (this.dead) return;
    const p = bac.total(g.player);
    const b = bac.total(g.banker);
    await this.payOut([h('b', { class: g.winner === 'tie' ? 'w-call' : 'w-raise' }, g.winner === 'tie' ? `A tie at ${p}. ` : `${g.winner === 'player' ? 'Player' : 'Banker'} wins, ${Math.max(p, b)} to ${Math.min(p, b)}. `)]);
  }

  private async sweep() {
    this.keys = [];
    this.dealerKeys = [];
    this.over.querySelectorAll('.tot').forEach((x) => x.remove());
    await this.stage?.sweep();
  }

  // --- Blackjack --------------------------------------------------------------------------------------------
  /** Give every card in the engine a card on the table, dealing any that are missing. */
  private async lay(s: number) {
    const g = this.g as bj.BjState;
    const hs = g.hands[s]!;
    const ks = (this.keys[s] ??= []);
    const at = (i: number, j: number): Place => ({ hand: `${s}.${i}`, index: j, count: hs[i]!.cards.length, hands: hs.length });
    for (let i = 0; i < hs.length; i++) ks[i] ??= [];
    await this.stage?.arrange(ks.flatMap((row, i) => row.map((k, j) => [k, at(i, j)] as [string, Place])));
    for (let i = 0; i < hs.length; i++) for (let j = ks[i]!.length; j < hs[i]!.cards.length; j++) {
      const key = `c${this.nextKey++}`;
      ks[i]!.push(key);
      sound('deal');
      await this.stage?.deal(key, hs[i]!.cards[j]!, at(i, j));
    }
    this.totals();
  }
  private async dealIn(g: bj.BjState) {
    await this.sweep();
    if (bj.dealBlackjack(g)) this.headline(g.round > 1 ? 'New shoe. The count starts again.' : 'A fresh shoe.');
    else this.headline('Cards are out.');
    this.persist();
    this.el.classList.add('playing');
    this.resize();
    await this.dealOut(g);
    if (this.dead) return;
    if (g.phase === 'insure') return this.offer(g);
    if (g.phase === 'done') return this.showDown(g);
    await this.others(g);
  }
  private async dealOut(g: bj.BjState) {
    const seats = bj.order(g);
    this.keys = g.seats.map(() => []);
    for (let k = 0; k < 2; k++) {
      for (const s of seats) {
        const key = `c${this.nextKey++}`;
        (this.keys[s]![0] ??= []).push(key);
        sound('deal');
        const p = this.stage?.deal(key, g.hands[s]![0]!.cards[k]!, { hand: `${s}.0`, index: k, count: 2, hands: 1 });
        if (s === 0) await p;
        else await this.beat(110);
      }
      const key = `d${this.nextKey++}`;
      this.dealerKeys.push(key);
      sound('deal');
      await this.stage?.deal(key, k === 0 ? g.dealer[0]! : -1, { hand: 'dealer', index: k, count: 2 });
      this.totals();
    }
  }
  /** Back at a table that was left in the middle of a hand. */
  private async resumeHand() {
    const g = this.g as bj.BjState;
    this.busy = true;
    this.el.classList.add('playing');
    this.resize();
    const speed = this.stage?.speed ?? 1;
    if (this.stage) this.stage.speed = 0;
    this.keys = g.seats.map(() => []);
    for (const s of bj.order(g)) await this.lay(s);
    for (const [i, c] of g.dealer.entries()) {
      const key = `d${this.nextKey++}`;
      this.dealerKeys.push(key);
      await this.stage?.deal(key, i === 1 && g.phase !== 'dealer' ? -1 : c, { hand: 'dealer', index: i, count: g.dealer.length });
    }
    if (this.stage) this.stage.speed = speed;
    this.paint();
    this.totals();
    if (g.phase === 'insure') return this.offer(g);
    await this.others(g);
  }
  private offer(g: bj.BjState) {
    for (const s of g.seats.slice(1)) if (insuresFor(g, s.id)) {
      bj.insure(g, s.id, true);
      this.note(s.id, 'Insured');
    }
    if (!this.hero.bets.main || this.hero.bank < this.hero.bets.main / 2) return void this.insure(false);
    this.busy = false;
    this.headline(`Dealer shows an ace. Insurance for ${usd(this.hero.bets.main / 2)}?`);
    sound('turn');
    const a = advise(g)!;
    this.saved.meta.chances++;
    this.controls.replaceChildren(h('div', { class: 'presets' }, this.app.settings.suggest ? this.tip(a) : null),
      h('div', { class: 'acts' }, this.askBtn(), h('button', { class: 'btn call', 'data-testid': 'insure-no', onclick: () => void this.insure(false) }, 'No thanks'), h('button', { class: 'btn', 'data-testid': 'insure-yes', onclick: () => void this.insure(true) }, 'Insure')));
  }
  private async insure(yes: boolean) {
    const g = this.g as bj.BjState;
    if (g.phase !== 'insure') return;
    this.busy = true;
    if (this.hero.bets.main) {
      this.mark(markInsurance(g, yes));
      if (this.hinted) this.saved.meta.hints++;
    }
    this.hinted = false;
    bj.insure(g, 0, yes);
    bj.afterPeek(g);
    this.persist();
    if ((g.phase as string) === 'done') return this.showDown(g);
    this.headline('Nobody home. Play on.');
    await this.others(g);
  }
  /** Everyone before you plays, then it is your turn, then the dealer's. */
  private async others(g: bj.BjState) {
    while (g.phase === 'play' && !this.dead) {
      const { seat: s, hand: i } = g.turn;
      if (s === 0) return this.myTurn(g);
      this.stage?.turn(s);
      const m = playFor(g, s, this.tone(s), whim);
      await this.beat(420);
      if (this.dead) return;
      this.split(m, s, i);
      bj.move(g, m);
      this.persist();
      this.note(s, MOVE_NAME[m], m === 'double' || m === 'split' ? 'raise' : 'check');
      this.stage?.signal(s, m === 'hit' ? 'call' : m === 'double' || m === 'split' ? 'raise' : 'check');
      this.paint();
      await this.lay(s);
      if (bj.count(g.hands[s]![i]!.cards).total > 21) {
        this.note(s, 'Bust', 'fold');
        this.stage?.signal(s, 'fold');
      }
    }
    this.stage?.turn(-1);
    if (g.phase === 'dealer' && !this.dead) await this.dealerPlays(g);
    else if (g.phase === 'done') await this.showDown(g);
  }
  private split(m: bj.BjMove, s: number, i: number) {
    if (m === 'split') this.keys[s]!.splice(i + 1, 0, [this.keys[s]![i]!.pop()!]);
  }
  private myTurn(g: bj.BjState) {
    this.busy = false;
    this.hinted = false;
    this.saved.meta.chances++;
    this.stage?.turn(0);
    this.totals();
    this.odds();
    sound('turn');
    const h0 = g.hands[0]!;
    const cs = h0[g.turn.hand]!.cards;
    this.headline(`${h0.length > 1 ? `Hand ${g.turn.hand + 1}: you` : 'You'} have ${bj.totalText(cs).replace(/^S/, 's')} against ${bj.totalText(g.dealer.slice(0, 1)).replace('Soft 11', 'an ace')}.`);
    this.say.textContent = `Your cards: ${cs.map(cardLabel).join(', ')}. Dealer shows ${cardLabel(g.dealer[0]!)}.`;
    const M = bj.moves(g);
    const S = this.app.settings;
    const b = (m: bj.BjMove, cls = '') => (M.includes(m) ? h('button', { class: cls, 'data-testid': m, onclick: () => void this.act(m) }, MOVE_NAME[m]) : null);
    const a = advise(g)!;
    this.controls.replaceChildren(h('div', { class: 'presets' }, S.suggest ? this.tip(a) : null, b('double', 'chip-btn'), b('split', 'chip-btn'), b('surrender', 'chip-btn')), h('div', { class: 'acts' }, this.askBtn(), b('stand', 'btn call'), b('hit', 'btn primary')));
  }
  private async act(m: bj.BjMove) {
    const g = this.g as bj.BjState;
    if (this.busy || g.phase !== 'play' || g.turn.seat !== 0) return;
    this.busy = true;
    this.controls.replaceChildren();
    if (this.hinted) this.saved.meta.hints++;
    const i = g.turn.hand;
    const marked = markPlay(g, m);
    this.split(m, 0, i);
    bj.move(g, m);
    this.persist();
    this.mark(marked);
    sound(m === 'double' || m === 'split' ? 'chips' : m === 'stand' ? 'check' : 'deal');
    this.paint();
    await this.lay(0);
    if (this.dead) return;
    if (bj.count(g.hands[0]![i]!.cards).total > 21) sound('bust');
    await this.others(g);
  }
  private async dealerPlays(g: bj.BjState) {
    this.controls.replaceChildren(h('p', { class: 'waiting' }, 'Dealer plays'));
    this.readout.textContent = '';
    this.bar.set(null);
    await this.beat(260);
    await this.stage?.reveal(this.dealerKeys[1]!, g.dealer[1]!);
    this.totals();
    for (;;) {
      await this.beat(330);
      if (this.dead) return;
      const c = bj.dealerStep(g);
      if (c === null) break;
      const n = g.dealer.length;
      await this.stage?.arrange(this.dealerKeys.map((k, i) => [k, { hand: 'dealer', index: i, count: n }]));
      const key = `d${this.nextKey++}`;
      this.dealerKeys.push(key);
      sound('deal');
      await this.stage?.deal(key, c, { hand: 'dealer', index: n - 1, count: n });
      this.totals();
    }
    this.persist();
    await this.result(g);
  }
  private async showDown(g: bj.BjState) {
    await this.beat(250);
    await this.stage?.reveal(this.dealerKeys[1]!, g.dealer[1]!);
    this.totals();
    await this.result(g);
  }
  private async result(g: bj.BjState) {
    this.persist();
    this.totals();
    await this.payOut([bj.count(g.dealer).total > 21 ? `Dealer busts with ${bj.count(g.dealer).total}. ` : `Dealer has ${bj.totalText(g.dealer).replace(/^([BS])/, (c) => c.toLowerCase())}. `]);
  }

  // --- After it ------------------------------------------------------------------------------------------------
  private async payOut(lead: (string | Node)[]) {
    const g = this.g;
    if (this.dead) return;
    const s = this.hero;
    const played = Object.keys(s.last).length > 0;
    const net = s.net;
    this.headline(...lead, ...(played && net ? [h('b', { class: net > 0 ? 'w-raise' : 'w-allin', 'data-testid': 'net' }, net > 0 ? `You win ${usd(net)}.` : `You lose ${usd(-net)}.`)] : played && g.game !== 'craps' ? [h('b', { 'data-testid': 'net' }, 'You get your bet back.')] : []));
    sound(net > 0 ? 'win' : net < 0 ? 'bust' : 'check');
    for (const x of g.seats) if (x.net && x.id) {
      this.note(x.id, `${x.net > 0 ? '+' : ''}${usd(x.net)}`, x.net > 0 ? 'raise' : 'fold');
      if (x.net > 0) this.stage?.signal(x.id, 'win');
    }
    // In craps, bets that stay up stay where they are.
    if (g.game === 'craps') await this.beat(700);
    else await Promise.all(g.seats.filter((x) => Object.keys(x.last).length).map((x) => this.stage?.settle(x.id, Object.values(x.last).length ? cents(x.net + this.stakeOf(x.id)) : 0, g.min / 5)));
    this.react();
    open(g);
    if (this.dead) return;
    const quiz = this.app.settings.questions && !this.asked && g.round > 1 && (g.game === 'blackjack' ? g.level >= 2 : true) && whim.next() < (g.game === 'blackjack' ? 0.18 : 0.34);
    for (const p of this.plates.keys()) if (!g.seats[p]!.net) this.note(p, '');
    this.betting();
    if (quiz) await this.question();
  }
  /** What was at risk this round, extra blackjack bets included. */
  private stakeOf(i: number) {
    const g = this.g;
    if (g.game === 'blackjack') return g.hands[i]!.reduce((a, x) => a + x.bet, 0) + (g.insured[i] ?? 0);
    return Object.values(g.seats[i]!.last).reduce((a, b) => a + b, 0);
  }

  private mark(m: HouseMark, speak = m.kind !== 'bet') {
    this.saved.marks = [...this.saved.marks, m].slice(-600);
    if (!this.app.settings.coachTalk || !speak) return;
    const good = m.grade === 'best' || m.grade === 'good';
    this.coachLine.hidden = false;
    this.coachLine.replaceChildren(gradeMark(m.grade), ` ${pickVoice(this.coach, good ? 'good' : 'bad', this.g.round + this.saved.marks.length)}${good ? '' : ` ${m.better}${/[.!]$/.test(m.better) ? '' : '.'}`}`);
  }

  /** The dealer turns to you with something a croupier should know. */
  private question(practice = false): Promise<void> {
    const q = ask(this.g, whim);
    const d = DEALERS[this.g.game];
    this.asked = true;
    return new Promise((done) => {
      const body = h('div', { class: 'question', 'data-testid': 'question' });
      let over = false;
      const choose = (i: number) => {
        over = true;
        const right = i === q.answer;
        if (!practice) {
          this.saved.meta.asked++;
          this.mark({ round: this.g.round, kind: 'question', what: q.prompt, better: q.options[q.answer]!, grade: right ? 'best' : 'mistake', accuracy: right ? 100 : 15, cost: 0 }, false);
          this.persist();
        }
        sound(right ? 'win' : 'bust');
        body.replaceChildren(h('p', { class: 'ask-line' }, q.prompt), h('ul', { class: 'answers' }, q.options.map((o, k) => h('li', { class: k === q.answer ? 'right' : k === i ? 'wrong' : '' }, o, k === q.answer ? ' ✓' : k === i ? ' ✗' : ''))),
          h('p', { 'data-testid': 'verdict' }, h('strong', null, right ? 'Correct. ' : 'Not quite. '), q.why), h('button', { class: 'btn primary', 'data-testid': 'carry-on', onclick: () => s.close() }, practice ? 'Done' : 'Carry on'));
        body.querySelector('button')?.focus();
      };
      body.append(h('div', { class: 'person' }, face(d.id, '', 'face big'), h('p', { class: 'ask-line' }, q.prompt)), h('div', { class: 'answers' }, q.options.map((o, i) => h('button', { class: 'btn', 'data-testid': `answer-${i}`, onclick: () => choose(i) }, o))));
      const s = sheet(`${d.name} asks`, body, { onClose: () => {
        // Closing without answering simply skips it.
        void over;
        done();
      } });
    });
  }

  private advice() {
    const a = advise(this.g);
    if (!a) return;
    this.hinted = true;
    const c = this.coach;
    const s = sheet(c.name, h('div', { class: 'hint' },
      h('div', { class: 'hint-top' }, face(c.id, '', 'face big'), h('div', null, h('p', { class: 'quote' }, pickVoice(c, 'open', this.g.round)), h('p', { class: 'advice', 'data-testid': 'advice' }, a.label))),
      h('p', { class: 'short' }, a.short),
      h('button', { class: 'btn primary', 'data-testid': 'do-it', onclick: () => {
        s.close();
        this.perform(a.move);
      } }, a.label),
      h('dl', { class: 'reasons', 'data-testid': 'reasons' }, a.reasons.slice(0, c.shows === 1 ? 2 : 9).map((r) => h('div', null, h('dt', null, r.title), h('dd', null, r.text)))),
      a.alternative ? h('section', { class: 'bolder', 'data-testid': 'alternative' }, h('h3', null, `Riskier, still reasonable: ${a.alternative.label}`), h('p', null, a.alternative.text), h('button', { class: 'btn', onclick: () => {
        s.close();
        this.perform(a.alternative!.move);
      } }, a.alternative.label)) : null,
      c.shows >= 2 && a.table.length ? h('table', { class: 'lines' }, h('thead', null, h('tr', null, h('th', null, 'Choice'), h('th', null, 'Average result per $100'))), h('tbody', null, a.table.map((l, i) => h('tr', { class: i === 0 ? 'top' : '' }, h('th', { scope: 'row' }, l.label), h('td', { class: 'num' }, `${l.per100 > 0.005 ? '+' : l.per100 < -0.005 ? '−' : ''}$${Math.abs(l.per100).toFixed(2)}`))))) : null,
      h('p', { class: 'fine' }, this.g.game === 'blackjack' ? 'Worked out from the cards still unseen.' : 'Worked out from every way the round can go. These are long-run averages: any single round is luck.')), { cls: 'hint-sheet' });
  }

  // --- Feelings and talk -------------------------------------------------------------------------------------------
  private react() {
    if (!this.app.settings.moods) return;
    const g = this.g;
    const pair = (i: number) => ({ m: this.minds[i]!, ch: characterOf(this.app, g.seats[i]!.avatar) });
    const out = g.seats.map((s) => outcomeOf(g, s.id));
    g.seats.forEach((s, i) => {
      if (s.out && !out[i]!.played) return;
      const { m, ch } = pair(i);
      afterHand(m, ch, out[i]!, whim);
      ch.hands++;
    });
    tableTalk(g.seats.slice(1).filter((s) => !s.out).map((s) => pair(s.id)), pair(0));
    if (g.round % 5 === 0) void keepCharacters(this.app, g.seats.map((s) => s.avatar)).catch(() => {});
    this.stage?.seat(g.seats.map((s) => (s.out ? null : s.avatar)));
    this.paintMoods();
    const others = g.seats.slice(1).filter((s) => !s.out).sort((a, b) => Math.abs(b.net) - Math.abs(a.net));
    const top = others[0];
    if (!top) return;
    const x = out[top.id]!;
    const cue: Cue = x.badBeat ? 'badbeat' : x.won ? (x.swing > 0.4 ? 'bigwin' : 'win') : top.net < 0 ? 'lose' : 'idle';
    this.speak(out[0]!.swing < -0.25 && x.won ? top.id : cue === 'idle' ? others[whim.int(others.length)]!.id : top.id, out[0]!.swing < -0.25 && x.won ? 'heroLost' : cue);
  }
  private speak(seat: number, cue: Cue, sure = false) {
    const S = this.app.settings;
    const s = this.g.seats[seat];
    if (!S.moods || !S.trash || !s || (!sure && performance.now() < this.quietUntil)) return;
    const mood = this.minds[seat]!.mood;
    if (!sure && whim.next() > chatty(characterOf(this.app, s.avatar).traits, mood, cue)) return;
    const text = line(cue, mood, whim, this.recentTalk);
    this.recentTalk = [text, ...this.recentTalk].slice(0, 14);
    this.quietUntil = performance.now() + 6000;
    this.over.querySelectorAll('.bubble').forEach((x) => x.remove());
    const st = this.stage;
    if (!st || this.dead) return;
    const el = h('div', { class: 'bubble', 'data-testid': 'bubble' }, text);
    this.over.append(el);
    const a = st.plate(seat);
    const w = el.offsetWidth;
    const W = this.felt.clientWidth;
    const x = Math.max(w / 2 + 6, Math.min(W - w / 2 - 6, a.x));
    el.style.setProperty('--nib', `${Math.max(-w / 2 + 14, Math.min(w / 2 - 14, a.x - x))}px`);
    el.style.left = `${x - w / 2}px`;
    el.style.top = `${Math.max(48, a.y + (st.people ? 8 : 34))}px`;
    this.say.textContent = `${s.name} says: ${text}`;
    setTimeout(() => el.classList.add('off'), 1900 + text.length * 45);
    setTimeout(() => el.remove(), 2250 + text.length * 45);
  }
  private meet(i: number) {
    if (!this.app.settings.moods) return toast('Turn on moods in the settings to see how players feel');
    const g = this.g;
    const sp = i ? specialOf(g.game, g.seats[i]!.avatar) : undefined;
    const who = g.seats[i]!;
    const tonight = cents(who.bank + staked(who) - who.bought);
    const shell = { g: { seats: g.seats, hero: 0, handNo: g.round }, spoken: (this.saved.spoken ??= {}) };
    playerSheet(this.app, shell, i, this.minds, {
      changed: () => {
        this.paintMoods();
        this.persist();
      },
      said: (id, cue) => this.speak(id, cue, true),
      extra: sp ? h('section', { class: 'special', 'data-testid': 'special' }, h('h3', null, `At this table: ${sp.title.toLowerCase()}`), h('p', null, sp.about), h('p', { class: 'fine' }, sp.truth), h('p', null, tonight === 0 ? 'So far tonight: even.' : `So far tonight: ${tonight > 0 ? 'up' : 'down'} ${usd(Math.abs(tonight))}.`)) : undefined,
    });
  }

  // --- Panel, look and menu --------------------------------------------------------------------------------------------
  private flipPanel() {
    this.app.set('panel', this.app.settings.panel === 'slim' ? 'full' : 'slim');
    this.paintPanel();
  }
  private paintPanel() {
    const slim = this.app.settings.panel === 'slim';
    this.dock.classList.toggle('slim', slim);
    this.panelBtn.replaceChildren(icon(slim ? 'full' : 'slim'));
    this.panelBtn.setAttribute('aria-label', slim ? 'Show the full panel' : 'Show the minimal panel');
  }
  private pickLook() {
    lookSheet(this.app, this.look, () => {
      this.saved.look = { ...this.look };
      this.persist();
      roomStyle(this.el, this.look.design);
      this.stage?.setView(this.look.view);
      this.stage?.setDesign(this.look.design);
      this.resize(true);
    });
  }
  private menu() {
    const info = HOUSE_INFO[this.g.game];
    const S = this.app.settings;
    const { deck, design } = S;
    const m = sheet('Table', [h('h3', null, `How ${info.name.toLowerCase()} works`), h('ul', { class: 'rules' }, info.rules.map((r) => h('li', null, r))),
      h('button', { class: 'btn', 'data-testid': 'practice', onclick: () => {
        m.close();
        void this.question(true);
      } }, 'Give me a practice question'), settingsForm(this.app, true)], {
      onClose: () => {
        setSound(S.sound);
        this.paintPanel();
        if (design !== S.design) this.look.design = S.design;
        if (deck !== S.deck) {
          this.stage?.destroy();
          this.stage = null;
          void this.mount().then(async () => {
            if (this.g.phase !== 'bet') return this.app.go(`casino/${this.g.game}`);
            this.keys = [];
            this.dealerKeys = [];
            this.paint();
            this.layout();
          });
          return;
        }
        roomStyle(this.el, this.look.design);
        this.stage?.setBack(S.back);
        this.stage?.setCardSize(S.cardSize);
        if (design !== S.design) this.stage?.setDesign(this.look.design);
        if (this.stage) this.stage.speed = this.pace();
        this.resize(true);
        this.paintMoods();
        if (this.g.phase === 'bet' && !this.busy) this.betControls();
        else if (this.g.game === 'blackjack' && this.g.phase === 'play' && !this.busy) this.myTurn(this.g);
      },
    });
  }

  private persist() {
    const row = houseRow(this.app, this.g.game);
    row.save = this.saved;
    void keepHouse(this.app, this.g.game).catch(() => toast('This game could not be saved. Check your connection.'));
  }
  private leave() {
    const mid = this.g.phase !== 'bet' || this.busy;
    const s = sheet('Leave the table?', [h('p', null, 'Your game is saved after every round. Come back to it from the Casino screen whenever you like.'),
      h('div', { class: 'stack-btns' },
        h('button', { class: 'btn primary', 'data-testid': 'save-leave', onclick: () => {
          s.close();
          this.destroy();
          this.app.go('casino');
        } }, 'Save and leave'),
        h('button', { class: 'btn', 'data-testid': 'end-game', onclick: async () => {
          s.close();
          if (mid) return toast('Finish this round first, then cash out.');
          if (!this.g.round) {
            houseRow(this.app, this.g.game).save = null;
            await keepHouse(this.app, this.g.game);
            this.destroy();
            return this.app.go('casino');
          }
          if (await confirmSheet('Cash out?', 'Your session is rated on how well you decided and answered, not on what you won.', 'Cash out')) await this.finish();
        } }, 'Cash out and finish'))]);
  }
  private async finish() {
    const e: HouseEnding = closeHouse(this.app, this.saved);
    await this.app.api.addSession(e.session);
    this.app.sessions.unshift({ ...e.session, userId: this.app.me.id });
    this.destroy();
    this.el.replaceWith(houseEndingScreen(this.app, this.saved, e));
  }

  destroy() {
    this.dead = true;
    this.observer.disconnect();
    this.stage?.destroy();
    this.stage = null;
  }
}
export { nameOf };
export type { Signal };
