import type { App } from '../app/app';
import { closeHand, freeFace, MAX_SEATS, resultText, type SavedGame } from '../app/session';
import { characterOf } from '../app/minds';
import { standingHelp } from '../app/settings';
import type { Odds } from '../core/ai/analysis';
import { cardToString } from '../core/cards';
import { type Action, addSeat, boardNeeds, type Card, type GameEvent, knownCards, legal, reload, type Seat, setHole, settle, type Showdown, sidePots, viewFor } from '../core/engine';
import { coachById } from '../core/coaches';
import { passTo, type Step, step, undoStep } from '../core/replay';
import { VARIANTS } from '../core/variants';
import { pickCards } from './card-picker';
import { face, h, sheet, toast, toggle } from './dom';
import { hintSheet } from './hint-sheet';
import { numberBox } from './real-setup';
import { handReview } from './review';
import { miniCard, TableScreen } from './table-screen';

const HOLE = ['', 'one card', 'two cards', 'three cards', 'four cards', 'five cards'];

/**
 * The table screen for a game played with real cards. Nothing is dealt or decided here: every
 * move, card and showdown is entered, and the engine keeps the pots, the turn and the rules.
 */
export class RealTable extends TableScreen {
  private busy = false;
  /** After taking something back, do not push the next question in your face. */
  private quiet = false;
  private story: (string | Node)[] = [];
  private oddsFor = '';
  private wake: { release(): Promise<void> } | null = null;
  private undoBtn = h('button', { class: 'chip-btn undo', 'data-testid': 'undo-step', onclick: () => void this.undo() }, 'Undo');
  private awake = () => void this.stayAwake();

  constructor(app: App, saved: SavedGame) {
    super(app, saved);
    this.el.classList.add('real');
    document.addEventListener('visibilitychange', this.awake);
    this.awake();
  }

  /** A phone lying on the table should not go dark between moves. */
  private async stayAwake() {
    if (this.dead || document.visibilityState !== 'visible') return;
    const nav = navigator as { wakeLock?: { request(t: 'screen'): Promise<{ release(): Promise<void> }> } };
    this.wake = (await nav.wakeLock?.request('screen').catch(() => null)) ?? null;
    if (this.dead) void this.wake?.release();
  }
  override destroy() {
    super.destroy();
    document.removeEventListener('visibilitychange', this.awake);
    void this.wake?.release().catch(() => {});
  }

  protected override keep() {
    this.app.live = this.saved;
    return this.app.keepGames();
  }
  protected override drop() {
    this.app.live = null;
    return this.app.keepGames();
  }
  /** Unlike a practice game, a finished hand can still be taken back, so it is kept until the next deal. */
  protected override persist() {
    void this.keep().catch(() => toast('This game could not be saved. Check your connection.'));
  }

  private get between() {
    return this.g.phase === 'done' || this.g.phase === 'idle' || this.g.phase === 'over';
  }
  private get open() {
    return this.saved.closed !== this.g.handNo && this.g.handNo > 0;
  }

  // --- The flow of a hand -----------------------------------------------------------------
  protected override async loop() {
    const g = this.g;
    if (this.dead) return;
    const quiet = this.quiet;
    this.quiet = false;
    this.busy = false;
    this.paintHand();
    switch (g.phase) {
      case 'idle':
        return this.ready();
      case 'done':
      case 'over':
        return void this.handOver();
      case 'cards':
        return this.waitForBoard(quiet);
      case 'show':
        return this.waitForShowdown(quiet);
      default:
    }
    if (g.toAct === g.hero && this.known) return this.myTurn();
    this.pending = null;
    const who = g.seats[g.toAct]!;
    const L = legal(g);
    this.news.replaceChildren(...this.story, `${this.story.length ? '. ' : ''}${who.id === g.hero ? 'Your turn' : `${who.name} to act`}`, L.toCall ? `, ${this.fmt(L.toCall)} to call.` : '.');
    this.say.textContent = this.news.textContent;
    this.betControls(L, who, this.controls, (a) => void this.happen([a]));
    void this.watchOdds();
  }

  private ready() {
    this.news.textContent = 'Ready when the cards are dealt.';
    this.bar.set(null);
    this.readout.textContent = '';
    this.controls.replaceChildren(h('div', { class: 'acts' }, h('button', { class: 'btn', 'data-testid': 'edit-table', onclick: () => this.tableSheet() }, 'Edit table'), h('button', { class: 'btn primary', 'data-testid': 'next', onclick: () => void this.nextHand() }, this.g.handNo ? 'Next hand' : 'First hand')));
  }

  private async nextHand() {
    if (this.busy) return;
    const g = this.g;
    if (g.seats.filter((s) => !s.out && s.stack > 0).length < 2) return toast('You need two players with chips. Tap a player to add some.');
    this.busy = true;
    this.controls.replaceChildren();
    await this.close();
    this.story = [];
    await this.deal();
    this.busy = false;
    if (this.dead) return;
    const pick = !this.me.folded && this.askHole(true);
    if (pick) await pick;
    void this.loop();
  }

  /** Apply what happened at the table, one thing or several in a row. */
  private async happen(list: Step[]) {
    if (this.busy || this.dead) return;
    this.busy = true;
    this.pending = null;
    this.controls.replaceChildren();
    try {
      for (const s of list) {
        const ev = step(this.g, s);
        this.saved.replay!.acts.push(s);
        this.persist();
        await this.show?.play(ev);
        if (this.dead) return;
        this.syncText();
      }
    } catch (e) {
      toast(e instanceof Error ? e.message : 'That is not possible here');
    }
    this.busy = false;
    void this.loop();
  }

  private async undo() {
    const r = this.saved.replay;
    if (this.busy || !r || !this.open) return;
    if (!r.acts.length) return toast('Nothing to take back in this hand');
    this.busy = true;
    this.pending = null;
    await Promise.all(this.decisions);
    const before = this.saved.records?.length ?? 0;
    this.saved.g = undoStep(r, this.g);
    this.saved.records = (this.saved.records ?? []).filter((d) => (d.n ?? 0) < r.acts.length);
    this.saved.meta.decisions -= before - this.saved.records.length;
    this.coachLine.hidden = true;
    this.lastOdds = null;
    this.oddsFor = '';
    this.story = [];
    this.persist();
    for (const p of this.plates.values()) p.el.classList.remove('winner');
    this.show?.sync();
    this.syncText();
    this.quiet = true;
    void this.loop();
  }

  protected override onEvent(e: GameEvent) {
    super.onEvent(e);
    if (e.t === 'action') this.story = [...this.news.childNodes].map((x) => x.cloneNode(true));
    if (e.t === 'street') this.story = [];
  }

  // --- Cards --------------------------------------------------------------------------------
  private async askHole(first = false) {
    const g = this.g;
    const v = VARIANTS[g.variant];
    const cards = await pickCards({
      title: 'Your cards', note: `Tap the ${HOLE[v.hole]} you were dealt. ${coachById(this.app.profile.coachId).name.split(' ')[0]} needs them to give you advice.`, v, n: v.hole, taken: knownCards(g, g.hero), skip: first ? 'Play without the coach' : undefined,
    });
    if (!cards || this.dead) return;
    setHole(g, g.hero, cards);
    this.saved.replay!.hole = cards;
    this.pending = null;
    this.lastOdds = null;
    this.oddsFor = '';
    this.persist();
    this.show?.sync();
    this.syncText();
    if (!first && !this.busy) void this.loop();
  }

  /** The coach is there all hand long: for your turn, for a plan before it, or to ask for your cards. */
  protected override askCoach() {
    const g = this.g;
    if (this.busy) return;
    if (!this.known) return void this.askHole().then(() => {
      if (this.known && !this.dead) this.askCoach();
    });
    if (this.pending) return super.askCoach();
    const pass = passTo(g, g.hero);
    if (!pass) return toast('You have nothing left to decide in this round');
    if (!this.app.settings.suggest) this.saved.meta.hints++;
    const t = structuredClone(g);
    for (const a of pass) step(t, a);
    const coach = coachById(this.app.profile.coachId);
    hintSheet(this.app, this.app.brain.analyse(viewFor(t, t.hero), t.hero, coach.effort), {
      variant: g.variant, bb: g.stakes.bb, turn: g.log.length + g.handNo, fmt: this.fmt,
      note: `Your plan if ${this.actingBefore(pass)} ${pass.every((a) => a.type === 'fold') ? (pass.length > 1 ? 'fold' : 'folds') : pass.every((a) => a.type === 'check') ? (pass.length > 1 ? 'check' : 'checks') : 'check or fold'}. Ask again if someone bets.`,
    });
  }
  /** Without your cards there is nothing to suggest, so the same button asks for them. */
  protected override suggestion() {
    if (this.known || !(this.app.settings.suggest || this.app.settings.hints)) return super.suggestion();
    const coach = coachById(this.app.profile.coachId);
    return h('button', { class: 'tip', 'data-testid': 'cards-for-coach', onclick: () => void this.askHole() }, face(coach.id, ''), h('span', null, 'Set your cards'));
  }

  private waitForBoard(quiet: boolean) {
    const g = this.g;
    const street = VARIANTS[g.variant].streets[g.street]!;
    const n = boardNeeds(g);
    const ask = async () => {
      const cards = await pickCards({ title: street, note: n === 3 ? 'Tap the three cards on the table.' : 'Tap the new card on the table.', v: VARIANTS[g.variant], n, taken: knownCards(g) });
      if (cards && !this.dead && this.g === g && g.phase === 'cards') void this.happen([{ type: 'board', cards }]);
    };
    this.news.textContent = `Betting is done. Deal the ${street.toLowerCase()}.`;
    this.say.textContent = this.news.textContent;
    this.controls.replaceChildren(h('div', { class: 'acts' }, h('button', { class: 'btn primary', 'data-testid': 'deal-board', onclick: () => void ask() }, `Enter the ${street.toLowerCase()}`)));
    if (!quiet) void ask();
  }

  /** Keep the percentages moving while the others act. */
  private async watchOdds() {
    const g = this.g;
    const S = this.app.settings;
    if (!this.known || this.me.folded || !(S.showWin || S.showOuts || S.showFinish)) {
      this.bar.set(null);
      this.readout.textContent = '';
      return;
    }
    const key = `${this.saved.meta.id}.${g.handNo}.${this.saved.replay!.acts.length}`;
    if (this.oddsFor === key) return;
    this.oddsFor = key;
    this.saved.meta.help = Math.max(this.saved.meta.help, standingHelp(S));
    const o: Odds | null = await this.app.brain.odds(viewFor(g, g.hero), g.hero, S.readRanges).catch(() => null);
    if (!o || this.dead || this.oddsFor !== key || this.pending) return;
    this.lastOdds = o;
    this.showOdds(o);
  }

  protected override paintHand() {
    super.paintHand();
    const live = this.open && !this.between && this.me.hole.length > 0 && !this.me.folded;
    const made = this.hand.querySelector('.made');
    if (live && made) {
      const text = made.textContent;
      made.replaceChildren(h('button', { class: this.known ? 'link plain' : 'chip-btn', 'data-testid': 'my-cards', 'aria-label': this.known ? `${text}. Change your cards` : 'Set your cards', onclick: () => void this.askHole() }, this.known ? text : 'Set your cards'));
    }
    this.undoBtn.disabled = !this.saved.replay?.acts.length;
    if (this.open) this.hand.querySelector('.stack')?.before(this.undoBtn);
  }

  // --- Showdown --------------------------------------------------------------------------------
  private waitForShowdown(quiet: boolean) {
    this.news.textContent = 'Showdown. Who had what?';
    this.say.textContent = this.news.textContent;
    this.controls.replaceChildren(h('div', { class: 'acts' }, h('button', { class: 'btn primary', 'data-testid': 'showdown', onclick: () => this.showdownSheet() }, 'Enter the showdown')));
    if (!quiet) this.showdownSheet();
  }

  private showdownSheet() {
    const g = this.g;
    const v = VARIANTS[g.variant];
    const inHand = g.seats.filter((s) => !s.folded && !s.out);
    const pots = sidePots(g.seats);
    const shown: Record<number, Card[]> = {};
    const mucked = new Set<number>();
    const picks = pots.map(() => ({ hi: new Set<number>(), lo: new Set<number>() }));
    const body = h('div', { class: 'showdown', 'data-testid': 'showdown-sheet' });
    const name = (s: Seat) => (s.id === g.hero ? 'You' : s.name);
    const input = (): Showdown => ({ shown, mucked: [...mucked], won: picks.map((p) => (p.hi.size ? { hi: [...p.hi], lo: [...p.lo] } : null)) });
    const draw = () => {
      let preview = '';
      let ok = false;
      try {
        const t = structuredClone(g);
        settle(t, input());
        preview = resultText(t);
        ok = true;
      } catch (e) {
        preview = e instanceof Error ? e.message : '';
      }
      const choose = (i: number, half: 'hi' | 'lo', label: string) => h('div', { class: 'who-won', role: 'group', 'aria-label': label }, h('small', null, label), h('div', { class: 'remarks' }, pots[i]!.eligible.map((id) => h('button', { class: 'chip-btn', 'aria-pressed': String(picks[i]![half].has(id)), 'data-testid': `won-${i}-${half}-${id}`, onclick: () => {
        const set = picks[i]![half];
        if (!set.delete(id)) set.add(id);
        draw();
      } }, name(g.seats[id]!)))));
      body.replaceChildren(
        h('ul', { class: 'hands' }, inHand.map((s) => {
          const cards = shown[s.id] ?? (s.hole.every((c) => c >= 0) ? s.hole : null);
          return h('li', null, face(s.avatar), h('strong', null, name(s)),
            h('button', { class: `cards-btn ${cards ? '' : 'chip-btn'}`, 'data-testid': `show-${s.id}`, 'aria-label': cards ? `Change ${name(s) === 'You' ? 'your' : `${s.name}’s`} cards` : undefined, onclick: async () => {
              const taken = [...g.board, ...inHand.filter((x) => x !== s).flatMap((x) => shown[x.id] ?? x.hole)].filter((c) => c >= 0);
              const got = await pickCards({ title: s.id === g.hero ? 'Your cards' : `${s.name}’s cards`, v, n: v.hole, taken });
              if (!got) return;
              shown[s.id] = got;
              mucked.delete(s.id);
              draw();
            } }, cards ? h('span', { class: 'cards-inline' }, cards.map((c) => miniCard(cardToString(c)))) : 'Add cards'),
            h('button', { class: 'chip-btn', 'aria-pressed': String(mucked.has(s.id)), 'data-testid': `muck-${s.id}`, onclick: () => {
              if (!mucked.delete(s.id)) mucked.add(s.id);
              draw();
            } }, 'Gave up'));
        })),
        h('details', { open: picks.some((p) => p.hi.size) }, h('summary', { 'data-testid': 'just-won' }, 'Or just say who won'),
          h('p', { class: 'fine' }, 'Tap two names if they split it.'),
          pots.map((p, i) => {
            const label = pots.length === 1 ? `Pot ${this.fmt(p.amount)}` : `${i === 0 ? 'Main pot' : `Side pot ${i}`} ${this.fmt(p.amount)}`;
            return [choose(i, 'hi', v.hiLo ? `${label}, high half` : label), v.hiLo ? choose(i, 'lo', 'Low half, if there was one') : null];
          })),
        h('p', { class: ok ? 'preview' : 'fine', 'data-testid': 'preview' }, `${preview}${/[.!]$/.test(preview) ? '' : '.'}`),
        h('button', { class: 'btn primary', disabled: !ok, 'data-testid': 'settle', onclick: () => {
          s.close();
          const { shown: a, mucked: b, won } = input();
          void this.happen([{ type: 'settle', shown: a, mucked: b, won: won!.some(Boolean) ? won : undefined }]);
        } }, 'Pay out'));
    };
    const s = sheet('Showdown', body);
    draw();
  }

  // --- After the hand ---------------------------------------------------------------------------
  protected override async handOver() {
    const g = this.g;
    this.bar.set(null);
    this.readout.textContent = '';
    const text = this.open || g.results.length ? resultText(g) : '';
    this.news.textContent = text;
    this.say.textContent = text;
    const over = g.phase === 'over' || (g.mode === 'tournament' && this.me.out);
    const records = this.saved.records ?? [];
    const buttons: Node[] = [];
    if (over) buttons.push(h('button', { class: 'btn primary', 'data-testid': 'finish', onclick: () => void this.finish() }, 'See your result'));
    else {
      if (records.length || this.decisions.length) buttons.push(h('button', { class: 'btn', 'data-testid': 'review', onclick: () => void this.reviewHand(text) }, 'Review'));
      buttons.push(h('button', { class: 'btn', 'data-testid': 'edit-table', onclick: () => this.tableSheet() }, 'Edit table'));
      if (g.mode === 'cash' && this.me.stack === 0) buttons.push(h('button', { class: 'btn primary', 'data-testid': 'rebuy', onclick: () => void this.close().then(() => {
        reload(g, g.hero);
        this.syncText();
        return this.nextHand();
      }) }, `Buy in, ${this.fmt(g.startingStack)}`));
      else buttons.push(h('button', { class: 'btn primary', 'data-testid': 'next', onclick: () => void this.nextHand() }, 'Next hand'));
    }
    this.controls.replaceChildren(h('div', { class: 'acts' }, buttons));
  }

  /** Put the hand on record. From here it can no longer be taken back. */
  private async close() {
    const g = this.g;
    if (!this.open || !(g.phase === 'done' || g.phase === 'over')) return;
    await Promise.all(this.decisions);
    if (!this.open) return;
    this.saved.closed = g.handNo;
    characterOf(this.app, 'you').hands++;
    const row = closeHand(this.saved, this.saved.records ?? [], this.handBb || g.stakes.bb);
    this.persist();
    await this.app.api.addHand(row).catch(() => toast('This hand could not be saved.'));
    this.paintHand();
  }

  private async reviewHand(text: string) {
    await this.close();
    const g = this.g;
    sheet('Hand review', [h('button', { class: 'btn primary', 'data-testid': 'replay', onclick: () => this.app.go(`review/${this.saved.meta.id}/${g.handNo}`) }, 'Replay on the table'),
      handReview(this.saved.records ?? [], this.me.hole.filter((c) => c >= 0).map(cardToString).join(' '), text)]);
  }

  protected override async finish() {
    await this.close();
    await super.finish();
  }

  // --- Players and the table ----------------------------------------------------------------------
  protected override meet(seat: number) {
    const g = this.g;
    const s = g.seats[seat]!;
    if (this.busy) return;
    if (this.between) return this.editPlayer(seat);
    if (seat === g.hero && this.known === false && !s.folded) return void this.askHole();
    const pass = g.phase === 'bet' && !s.folded && !s.allIn && !s.out ? passTo(g, seat) : null;
    const body = h('div', { class: 'player-parts', 'data-testid': 'move-sheet' }, h('p', null, `${this.fmt(s.stack)} left${s.bet ? `, ${this.fmt(s.bet)} in this round` : ''}.`));
    const box = h('div', { class: 'controls' });
    const sh = sheet(s.name, body);
    if (pass) {
      const t = structuredClone(g);
      for (const a of pass) step(t, a);
      if (pass.length) {
        const names = this.actingBefore(pass);
        body.append(h('p', { class: 'fine', 'data-testid': 'pass-note' }, `${names} ${pass.length === 1 ? 'has' : 'have'} not acted yet. Choosing here marks ${pass.length === 1 ? 'that player' : 'them'} as ${pass.every((a) => a.type === 'fold') ? 'folded' : pass.every((a) => a.type === 'check') ? 'checked' : 'checked or folded'}.`));
      }
      body.append(box);
      this.betControls(legal(t), t.seats[seat]!, box, (a: Action) => {
        sh.close();
        void this.happen([...pass, a]);
      });
    } else body.append(h('p', null, s.folded ? 'Folded this hand.' : s.allIn ? 'All in.' : s.out ? 'Not playing.' : g.toAct === g.hero || g.phase !== 'bet' ? 'Not their turn yet.' : g.seats[g.hero]!.folded ? 'Already acted this round.' : 'Not their turn yet, or you act before them.'));
    body.append(this.nameField(s));
  }

  private actingBefore(pass: Action[]) {
    const g = structuredClone(this.g);
    const names: string[] = [];
    for (const a of pass) {
      names.push(g.seats[g.toAct]!.name);
      step(g, a);
    }
    return names.length < 2 ? names[0]! : `${names.slice(0, -1).join(', ')} and ${names.at(-1)}`;
  }

  private nameField(s: Seat) {
    const el = h('input', { type: 'text', class: 'name-box', value: s.name, maxlength: '14', autocomplete: 'off', 'data-testid': 'rename' }) as HTMLInputElement;
    el.addEventListener('change', () => {
      s.name = el.value.trim() || s.name;
      const label = this.plates.get(s.id)!.el.querySelector('.name');
      if (label?.firstChild) label.firstChild.textContent = s.name;
      this.persist();
    });
    return h('label', { class: 'entry' }, h('span', null, 'Name'), el);
  }

  private editPlayer(seat: number) {
    const g = this.g;
    const s = g.seats[seat]!;
    const cash = g.mode === 'cash';
    const k = g.cents ? 100 : 1;
    let add = 0;
    let fix = s.stack / k;
    const gone = !cash && s.out;
    // Chips change between hands only, so the finished hand is put away first.
    const change = async (f: () => void) => {
      sh.close();
      await this.close();
      f();
      this.syncText();
      this.show?.sync();
      this.persist();
      void this.loop();
    };
    const sh = sheet(s.name, h('div', { class: 'player-parts', 'data-testid': 'edit-player' },
      h('p', null, `${this.fmt(s.stack)}${cash ? `, bought in for ${this.fmt(s.bought)}` : ''}.`),
      this.nameField(s),
      gone ? null : [
        h('div', { class: 'with-btn' }, numberBox(cash ? 'Buy more chips' : 'Add chips', 0, (n) => {
          add = n;
        }, { cash, id: 'add-chips' }), h('button', { class: 'btn', 'data-testid': 'add-chips-go', onclick: () => add > 0 && void change(() => {
          s.stack += Math.round(add * k);
          s.bought += Math.round(add * k);
        }) }, 'Add')),
        h('div', { class: 'with-btn' }, numberBox('Correct the count to', fix, (n) => {
          fix = n;
        }, { cash, id: 'fix-chips' }), h('button', { class: 'btn', 'data-testid': 'fix-chips-go', onclick: () => void change(() => {
          s.stack = Math.round(fix * k);
        }) }, 'Set')),
        h('button', { class: 'btn', onclick: () => void change(() => {
          g.nextButton = seat;
          toast(`${seat === g.hero ? 'You have' : `${s.name} has`} the button next hand`);
        }) }, 'Give the dealer button'),
        cash ? h('button', { class: 'btn', 'data-testid': 'away', onclick: () => void change(() => {
          s.out = !s.out;
        }) }, s.out ? 'Back at the table' : seat === g.hero ? 'Sit out for now' : 'Left the table') : null,
      ]));
  }

  protected override menuTop() {
    return h('button', { class: 'btn', 'data-testid': 'menu-table', onclick: (e: Event) => {
      (e.target as HTMLElement).closest('dialog')?.close();
      this.tableSheet();
    } }, 'Blinds and players');
  }

  private tableSheet() {
    const g = this.g;
    const cash = g.mode === 'cash';
    const k = g.cents ? 100 : 1;
    const now = g.nextStakes ?? g.stakes;
    const b = { sb: now.sb / k, bb: now.bb / k, ante: now.ante / k };
    const idle = this.between;
    const save = () => {
      if (!(b.bb > 0) || b.sb > b.bb) return toast('The big blind must be more than zero and at least as big as the small blind');
      const next = { sb: Math.round(b.sb * k), bb: Math.round(b.bb * k), ante: Math.round(b.ante * k) };
      if (next.sb !== g.stakes.sb || next.bb !== g.stakes.bb || next.ante !== g.stakes.ante) {
        g.nextStakes = next;
        toast(`Blinds are ${this.fmt(next.sb)}/${this.fmt(next.bb)} from the next hand`);
      } else delete g.nextStakes;
      this.persist();
      sh.close();
    };
    const sh = sheet('Your table', h('div', { class: 'player-parts', 'data-testid': 'table-sheet' },
      h('section', null, h('h3', null, 'Blinds from the next hand'), h('div', { class: 'fields' },
        g.variant === 'short' ? null : numberBox('Small', b.sb, (n) => (b.sb = n), { cash, id: 'next-sb' }), numberBox(g.variant === 'short' ? 'Button blind' : 'Big', b.bb, (n) => (b.bb = n), { cash, id: 'next-bb' }), numberBox('Ante', b.ante, (n) => (b.ante = n), { cash, id: 'next-ante' })),
        h('button', { class: 'btn primary', 'data-testid': 'set-blinds', onclick: save }, 'Set blinds')),
      h('section', null, h('h3', null, 'Players'), idle ? null : h('p', { class: 'fine' }, 'Chips and seats can change between hands.'),
        h('ul', { class: 'hands' }, g.seats.map((s) => h('li', null, face(s.avatar), h('strong', null, s.id === g.hero ? `${s.name} (you)` : s.name), h('span', { class: 'num' }, this.fmt(s.stack)),
          idle ? h('button', { class: 'chip-btn', 'data-testid': `edit-${s.id}`, onclick: () => {
            sh.close();
            this.editPlayer(s.id);
          } }, 'Edit') : null))),
        idle && g.phase !== 'over' && g.seats.length < MAX_SEATS ? h('button', { class: 'btn', 'data-testid': 'join', onclick: () => {
          sh.close();
          this.joinSheet();
        } }, 'Someone joins') : null),
      toggle('Count this game', 'Changes your rating when you finish.', !this.saved.unranked, (x) => {
        this.saved.unranked = !x;
        this.persist();
      })));
  }

  private joinSheet() {
    const g = this.g;
    const cash = g.mode === 'cash';
    const k = g.cents ? 100 : 1;
    let name = '';
    let stack = g.startingStack / k;
    let after = g.seats.length - 1;
    const sh = sheet('Someone joins', h('div', { class: 'player-parts' },
      h('label', { class: 'entry' }, h('span', null, 'Name'), h('input', { type: 'text', class: 'name-box', maxlength: '14', placeholder: `Player ${g.seats.length + 1}`, autocomplete: 'off', 'data-testid': 'join-name', oninput: (e: Event) => {
        name = (e.target as HTMLInputElement).value.trim();
      } })),
      numberBox('Chips', stack, (n) => (stack = n), { cash, id: 'join-chips' }),
      h('label', { class: 'entry' }, h('span', null, 'Sits to the left of'), h('select', { onchange: (e: Event) => {
        after = Number((e.target as HTMLSelectElement).value);
      } }, g.seats.map((s) => h('option', { value: String(s.id), selected: s.id === after }, s.id === g.hero ? 'You' : s.name)))),
      h('button', { class: 'btn primary', 'data-testid': 'join-go', onclick: async () => {
        if (!(stack > 0)) return toast('Give them some chips');
        sh.close();
        await this.close();
        addSeat(g, after, { name: name || `Player ${g.seats.length + 1}`, avatar: freeFace(g.seats.map((s) => s.avatar)), stack: Math.round(stack * k) });
        this.over.querySelectorAll('.plate, .bet-label').forEach((x) => x.remove());
        this.plates.clear();
        this.buildPlates();
        this.resize(true);
        this.syncText();
        this.persist();
        void this.loop();
      } }, 'Add to the table')));
  }

  protected override get played() {
    return super.played + (this.open && this.g.phase === 'done' ? 1 : 0);
  }
  protected override async apply(a: Action) {
    this.busy = true;
    await super.apply(a);
  }
  protected override async myTurn() {
    this.oddsFor = '';
    await super.myTurn();
  }
}
