import type { App } from '../app/app';
import { GRADE_ORDER, reviewGame, worstGrade } from '../app/review';
import { money, resultText } from '../app/session';
import { PACE } from '../app/settings';
import { coachById } from '../core/coaches';
import { type GameEvent, type GameState, potTotal, viewFor } from '../core/engine';
import { keepNamesIn } from '../i18n';
import { replayTo, step } from '../core/replay';
import { describeHand, type VariantId, VARIANTS } from '../core/variants';
import type { DecisionRecord, Hand } from '../db/schema';
import { Show } from '../table/show';
import { lineChart } from './chart';
import { face, h, icon, toast } from './dom';
import { hintSheet } from './hint-sheet';
import { rack } from './rack';
import { gradeMark } from './review';
import { lookSheet, roomStyle } from './look';
import { badge, badgeText, clearOfHand, placeBet, placePlate, settleStage, spreadPlates, signalOf } from './signals';
import { createStage, type Look } from './stage';
import { miniCard, ordinal } from './table-screen';

const cards = (s: string) => h('span', { class: 'cards-inline' }, s.split(' ').filter(Boolean).map(miniCard));

/** First stop after a game: how it went, what to take from it, and where to look. */
export function gameReviewScreen(app: App, id: string) {
  const root = h('main', { class: 'page stats', 'data-testid': 'game-review' }, h('h1', null, 'Game review'), h('p', { class: 'waiting' }, 'Going back over your hands'));
  void app.api.hands().then((all) => {
    keepNamesIn(all);
    const r = reviewGame(all, id);
    const x = app.sessions.find((s) => s.id === id);
    if (!r.hands.length) return root.replaceChildren(h('h1', null, 'Game review'), h('p', null, 'The hands from this game are no longer stored.'));
    const first = r.hands[0]!;
    const coach = coachById(app.profile.coachId);
    const open = (no: number, step?: number) => app.go(`review/${id}/${no}${step === undefined ? '' : `/${step}`}`);
    const canStep = r.hands.some((q) => q.detail.replay);
    const start = r.hands.find((q) => q.detail.replay);
    // Chips before every hand, then after the last one.
    const stacks = r.hands.every((q) => q.detail.replay) ? r.hands.map((q) => q.detail.replay!.start.seats[q.detail.replay!.start.hero]!.stack) : [];
    if (stacks.length) {
      const last = r.hands.at(-1)!.detail.replay!;
      stacks.push(replayTo(last, last.acts.length).g.seats[last.start.hero]!.stack);
    }
    const fmt = (n: number) => money(first.detail.replay?.start ?? { mode: first.mode as 'cash' | 'tournament' }, n);
    const head = !x ? 'Game in progress' : x.mode === 'cash' ? `${x.netBb >= 0 ? 'Up' : 'Down'} ${Math.abs(x.netBb)} big blinds` : x.place === 1 ? 'You won' : `You finished ${ordinal(x.place!)} of ${x.players}`;
    root.replaceChildren(
      h('h1', null, 'Game review'),
      h('div', null,
        h('section', null, h('h2', null, head), h('p', null, `${VARIANTS[first.variant as VariantId].name}, ${r.hands.length} ${r.hands.length === 1 ? 'hand' : 'hands'}, ${r.decisions} decisions.`),
          h('p', { class: 'accuracy' }, h('b', { 'data-testid': 'review-accuracy' }, `${Math.round(r.accuracy)}%`), ` accuracy. Mistakes cost about ${r.lossBb.toFixed(1)} big blinds.`),
          h('div', { class: 'legend' }, GRADE_ORDER.map((g) => h('span', null, gradeMark(g), ' ', h('span', { class: 'num' }, String(r.grades[g]))))),
          canStep ? h('button', { class: 'btn primary', 'data-testid': 'step-through', onclick: () => open(start!.detail.no) }, 'Step through every hand') : null),
        h('section', null, h('h2', null, `What ${coach.name.split(' ')[0]} noticed`), h('div', { class: 'takeaway' }, face(coach.id, '', 'face big'),
          r.takeaways.length ? h('ul', { 'data-testid': 'takeaways' }, r.takeaways.map((t) => h('li', null, h('strong', null, t.title), h('p', null, `${t.times === 1 ? 'Once' : `${t.times} times`}, costing about ${t.cost.toFixed(1)} big blinds. ${t.advice}`))))
            : h('p', { 'data-testid': 'takeaways' }, 'No mistakes worth talking about. Try a tougher table.'))),
        r.moments.length ? h('section', null, h('h2', null, 'Key moments'), h('p', { class: 'fine' }, 'The decisions that cost you most. Tap one to see it on the table.'), h('div', { class: 'moments' }, r.moments.map((m) =>
          h('button', { class: 'moment', 'data-testid': 'moment', disabled: !r.hands.find((q) => q.detail.no === m.hand)?.detail.replay, onclick: () => open(m.hand, m.d.n) },
            h('strong', null, `Hand ${m.hand}, ${m.d.street.toLowerCase()}`), gradeMark(m.d.grade), cards(m.hole), h('span', { class: 'num down' }, `-${m.d.lossBb.toFixed(1)} bb`), h('p', null, `You: ${m.d.did}. Better: ${m.d.best}.`))))) : null,
        stacks.length > 2 ? h('section', null, lineChart({
          label: 'Your chips, hand by hand', values: stacks, now: `Finished with ${fmt(stacks.at(-1)!)}`, marks: r.hands.flatMap((q, i) => (['mistake', 'blunder'].includes(worstGrade(q)) ? [i] : [])),
          read: (i) => (i === r.hands.length ? `Finished with ${fmt(stacks[i]!)}` : `Before hand ${r.hands[i]!.detail.no}: ${fmt(stacks[i]!)}`),
        }), h('p', { class: 'fine' }, 'Coral dots are hands with a mistake or blunder.')) : null,
        r.streets.length ? h('section', null, h('h2', null, 'By street'), h('table', { class: 'data' }, h('thead', null, h('tr', null, ['Street', 'Decisions', 'Accuracy', 'Cost'].map((t) => h('th', null, t)))),
          h('tbody', null, r.streets.map((s) => h('tr', null, h('th', { scope: 'row' }, s.street), h('td', { class: 'num' }, String(s.n)), h('td', { class: 'num' }, `${Math.round(s.accuracy)}%`), h('td', { class: 'num' }, `${s.lossBb.toFixed(1)} bb`)))))) : null,
        h('section', null, h('h2', null, 'Every hand'), h('p', { class: 'fine' }, 'The stripe shows the worst grade in that hand. Grey means you had nothing to decide.'), h('div', { class: 'hand-list' }, r.hands.map((q) =>
          q.detail.replay ? h('a', { class: worstGrade(q), href: `#/review/${id}/${q.detail.no}`, 'aria-label': `Hand ${q.detail.no}, ${worstGrade(q) || 'no decisions'}` }, String(q.detail.no)) : null)))));
  });
  return root;
}

/** Steps through a finished hand on the real table, one action at a time. */
export class HandPlayer {
  readonly el: HTMLElement;
  private felt = h('div', { class: 'felt' });
  private over = h('div', { class: 'overlay' });
  private title = h('strong', { 'data-testid': 'review-title' });
  private sub = h('span');
  private viewBtn = h('button', { class: 'pill', 'data-testid': 'view', onclick: () => this.pickLook() }, 'View');
  private look!: Look;
  private openBtn = h('button', { class: 'pill wide-pill', 'data-testid': 'open-cards', 'aria-pressed': 'false', onclick: () => this.toggleCards() }, 'Show all');
  private bar = rack();
  private steps = h('div', { class: 'steps', 'aria-label': 'Your decisions in this hand' });
  private verdict = h('div', { class: 'verdict', 'aria-live': 'polite', 'data-testid': 'verdict', tabindex: '0' });
  private nav = h('div', { class: 'nav' });
  private labels = new Map<number, { el: HTMLElement; stack: HTMLElement; note: HTMLElement; bet: HTMLElement }>();
  private pot = h('div', { class: 'pot-label' });
  private hands: Hand[] = [];
  private hand!: Hand;
  private g!: GameState;
  private at = 0;
  private show: Show | null = null;
  private busy = false;
  private dead = false;
  private observer = new ResizeObserver(() => this.resize());
  private size = '';

  constructor(private app: App, private id: string, private no: number) {
    this.look = { view: app.settings.view, design: app.settings.design };
    this.el = h('main', { class: 'table-screen', 'data-testid': 'player' },
      h('header', { class: 'tbar' }, h('button', { class: 'round', 'aria-label': 'Back', 'data-testid': 'review-back', onclick: () => this.back() }, icon('back')), h('div', { class: 'tinfo' }, this.title, this.sub), this.openBtn, this.viewBtn),
      this.felt, h('section', { class: 'dock review-dock', 'aria-label': 'Review' }, this.bar.el, this.steps, this.verdict, this.nav));
    this.felt.append(this.over);
  }

  private back() {
    this.app.go(this.app.save?.meta.id === this.id ? 'table' : this.app.live?.meta.id === this.id ? 'real/table' : `review/${this.id}`);
  }

  async start() {
    const all = await this.app.api.hands();
    if (this.dead) return;
    keepNamesIn(all);
    this.hands = all.filter((x) => x.sessionId === this.id && x.detail.replay).sort((a, b) => a.detail.no - b.detail.no);
    const hand = this.hands.find((x) => x.detail.no === this.no);
    if (!hand) {
      toast('The replay of that hand is no longer stored.');
      return this.app.go(`review/${this.id}`);
    }
    this.hand = hand;
    this.g = replayTo(hand.detail.replay!, 0).g;
    this.build();
    await this.mount();
    this.observer.observe(this.felt);
    const wanted = Number(location.hash.split('/')[4]);
    const firstMine = hand.detail.decisions[0]?.n ?? 0;
    this.jump(Number.isInteger(wanted) && location.hash.split('/')[4] ? wanted : firstMine);
  }

  private build() {
    this.over.replaceChildren(this.pot);
    this.labels.clear();
    for (const s of this.g.seats) {
      const stack = h('span', { class: 'stack' });
      const note = h('span', { class: 'note' });
      const el = h('div', { class: 'plate' }, face(s.avatar), h('div', { class: 'who' }, h('span', { class: 'name' }, s.name), stack), note);
      const bet = h('div', { class: 'bet-label' });
      this.over.append(bet);
      if (s.id !== this.g.hero) this.over.append(el);
      this.labels.set(s.id, { el, stack, note, bet });
    }
  }

  private async mount(): Promise<void> {
    roomStyle(this.el, this.look.design);
    const stage = await createStage(this.app.settings, this.look).catch(() => null);
    if (!stage) return;
    if (this.dead) return stage.destroy();
    this.felt.prepend(stage.canvas);
    stage.canvas.setAttribute('aria-hidden', 'true');
    stage.setBack(this.app.settings.back);
    const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
    this.show = new Show(stage, () => this.g, { on: (e) => this.onEvent(e), layout: () => this.place() });
    this.show.speed = calm ? 0 : PACE[this.app.settings.pace] * 0.8;
    this.resize();
  }

  private pickLook() {
    lookSheet(this.app, this.look, () => {
      const st = this.show?.stage;
      if (!st) return;
      roomStyle(this.el, this.look.design);
      st.setDesign(this.look.design);
      st.setView(this.look.view);
      this.size = '';
      this.resize();
    });
  }

  private toggleCards() {
    const on = this.openBtn.getAttribute('aria-pressed') !== 'true';
    this.openBtn.setAttribute('aria-pressed', String(on));
    this.openBtn.textContent = on ? 'Hide' : 'Show all';
    if (this.show && !this.busy) {
      this.show.open = on;
      this.show.sync();
    }
  }

  private resize() {
    const r = this.felt.getBoundingClientRect();
    const size = `${Math.round(r.width)}x${Math.round(r.height)}`;
    if (!this.show || r.width < 10 || size === this.size) return;
    this.size = size;
    const v = VARIANTS[this.g.variant];
    this.show.stage.resize(r.width, r.height, this.g.seats.length, v.family === 'stud' ? 7 : v.hole);
    this.show.sync();
  }

  private place() {
    if (!this.show) return;
    const st = this.show.stage;
    this.felt.dataset.view = this.look.view;
    this.felt.classList.toggle('people', st.people);
    this.felt.classList.toggle('crowd', this.g.seats.length > 6);
    settleStage(st, this.g);
    for (const [id, p] of this.labels) {
      const spot = this.show.spot(id);
      placePlate(st, spot, p.el, this.felt.clientWidth);
      placeBet(st, spot, p.bet);
    }
    spreadPlates(st, [...this.labels].filter(([id]) => id !== this.g.hero).map(([, p]) => p.el), this.felt.clientWidth);
    const pot = st.project(st.layout.pot);
    this.pot.style.transform = `translate(${pot.x}px, ${clearOfHand(st, pot.y + 14)}px) translate(-50%, 0)`;
  }

  private onEvent(e: GameEvent) {
    if (e.t === 'action' && e.type !== 'draw') this.show?.stage.signal(this.show.spot(e.seat), e.allIn ? 'allin' : e.type);
    if (e.t === 'win') this.show?.stage.signal(this.show.spot(e.seat), 'win');
  }

  private record(): DecisionRecord | undefined {
    return this.hand.detail.decisions.find((d) => d.n === this.at);
  }

  private paint() {
    const g = this.g;
    const over = g.phase === 'done' || g.phase === 'over';
    const fmt = (n: number) => money(g, n);
    for (const [id, p] of this.labels) {
      const s = g.seats[id]!;
      p.stack.textContent = fmt(s.stack);
      const kind = signalOf(s, !over && s.hole.length > 0);
      badge(p.note, p.el, kind, s.out && s.total === 0 ? 'Out' : badgeText(s, kind, fmt), true);
      p.bet.dataset.kind = kind;
      p.bet.hidden = s.bet === 0;
      p.bet.textContent = fmt(s.bet);
      p.el.classList.toggle('folded', s.folded);
      p.el.classList.toggle('turn', !over && g.toAct === id);
    }
    if (this.show && !over) settleStage(this.show.stage, g);
    const inPot = over ? 0 : potTotal(g) - g.seats.reduce((a, s) => a + s.bet, 0);
    this.pot.hidden = inPot === 0;
    this.pot.textContent = `Pot ${fmt(inPot)}`;
    const me = g.seats[g.hero]!;
    const v = VARIANTS[g.variant];
    this.title.textContent = `Hand ${this.hand.detail.no}`;
    this.sub.textContent = over ? 'Result' : v.streets[g.street]!;

    const d = over ? undefined : this.record();
    this.bar.set(d ? d.equity : null, 0, d?.need ?? 0);
    this.steps.replaceChildren(...this.hand.detail.decisions.filter((x) => x.n !== undefined).map((x) =>
      h('button', { 'aria-label': `${x.street}, ${x.grade}`, 'aria-current': String(x.n === this.at && !over), onclick: () => this.jump(x.n!) }, gradeMark(x.grade))));
    if (d) {
      const coach = coachById(this.app.profile.coachId);
      const right = d.did === d.best || d.grade === 'best';
      this.verdict.replaceChildren(
        h('p', null, gradeMark(d.grade), ` You: ${d.did}.`, right ? '' : ` ${coach.name.split(' ')[0]} prefers: ${d.best}.`),
        h('p', { class: 'fine' }, `You held about ${Math.round(d.equity * 100)}% of the pot${d.need ? ` and needed ${Math.round(d.need * 100)}% to call` : ''}. `, h('button', { class: 'link', 'data-testid': 'why', onclick: () => this.explain() }, 'Full reasoning')),
        d.lines?.length ? h('table', { class: 'lines' }, h('tbody', null, d.lines.map((l, i) => h('tr', { class: `${i === 0 ? 'top' : ''} ${l.label === (d.chose ?? d.did) ? 'did' : ''}` }, h('th', { scope: 'row' }, l.label), h('td', { class: 'num' }, `${l.ev > 0.04 ? '+' : ''}${(Math.abs(l.ev) < 0.05 ? 0 : l.ev).toFixed(1)} bb`))))) : '');
    } else if (over) this.verdict.replaceChildren(h('p', null, resultText(g)), h('p', { class: 'fine' }, this.hand.netBb >= 0 ? `You gained ${this.hand.netBb.toFixed(1)} big blinds.` : `You lost ${Math.abs(this.hand.netBb).toFixed(1)} big blinds.`));
    else {
      const who = g.phase === 'cards' ? `The ${v.streets[g.street]!.toLowerCase()} comes` : g.phase === 'show' ? 'The showdown comes' : g.toAct === g.hero ? 'You act' : `${g.seats[g.toAct]!.name} acts`;
      this.verdict.replaceChildren(h('p', null, me.folded ? `You are out of this hand. ${who} next.` : `${who} next.`), h('p', { class: 'fine' }, me.folded || me.hole.some((c) => c < 0) ? '' : describeHand(v, me.hole, g.board)));
    }
    const i = this.hands.indexOf(this.hand);
    const go = (k: number) => this.app.go(`review/${this.id}/${this.hands[k]!.detail.no}`);
    const btn = (label: string, text: string, id: string, off: boolean, run: () => void, cls = '') => h('button', { class: `btn ${cls}`, 'aria-label': label, 'data-testid': id, disabled: off, onclick: run }, text);
    this.nav.replaceChildren(
      btn('Previous hand', '«', 'prev-hand', i <= 0, () => go(i - 1)), btn('Back one step', 'Back', 'step-back', this.at === 0, () => this.jump(this.at - 1)),
      over && i < this.hands.length - 1 ? btn('Next hand', 'Next hand', 'step-next', false, () => go(i + 1), 'primary') : over ? btn('Finish the review', 'Finish', 'step-next', false, () => this.back(), 'primary') : btn('Next step', 'Next', 'step-next', false, () => void this.next(), 'primary'),
      btn('Next hand', '»', 'next-hand', i >= this.hands.length - 1, () => go(i + 1)));
  }

  /** The engine rebuilt this exact position, so the coach can argue it again from scratch. */
  private explain() {
    const g = this.g;
    const coach = coachById(this.app.profile.coachId);
    hintSheet(this.app, this.app.brain.analyse(viewFor(g, g.hero), g.hero, coach.effort), { variant: g.variant, bb: g.stakes.bb, turn: g.log.length, fmt: (n) => money(g, n) });
  }

  private jump(n: number) {
    if (this.busy) return;
    this.at = Math.max(0, Math.min(n, this.hand.detail.replay!.acts.length));
    this.g = replayTo(this.hand.detail.replay!, this.at).g;
    this.show?.sync();
    this.paint();
  }

  private async next() {
    const a = this.hand.detail.replay!.acts[this.at];
    if (this.busy || !a) return;
    this.busy = true;
    const ev = step(this.g, structuredClone(a));
    this.at++;
    await this.show?.play(ev);
    this.busy = false;
    if (!this.dead) this.paint();
  }

  destroy() {
    this.dead = true;
    this.observer.disconnect();
    this.show?.destroy();
    this.show = null;
  }
}
