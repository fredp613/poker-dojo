import { type GameState, type Seat, variantOf } from '../core/engine';
import type { Signal } from '../table/looks';
import type { Stage } from '../table/pose';
import { h, svg } from './dom';

/** What a seat's status means, from the same words the engine uses. */
export function signalOf(s: Seat, inHand: boolean): Signal {
  if (s.last === 'Fold' || (inHand && s.folded && !s.out)) return 'fold';
  if (s.last === 'All in' || (s.allIn && inHand)) return 'allin';
  if (s.last === 'Raise' || s.last === 'Bet') return 'raise';
  if (s.last === 'Call') return 'call';
  if (s.last === 'Check') return 'check';
  return 'none';
}

const MARK: Partial<Record<Signal, string>> = {
  raise: '<path d="M8 2 14 9h-4v5H6V9H2z"/>',
  allin: '<path d="M9 1 3 9h4l-1 6 7-9H9z"/>',
  call: '<path d="M2 8.5 6 12.5 14 4" fill="none" stroke="currentColor" stroke-width="2.6"/>',
  check: '<path d="M3 8h10" stroke="currentColor" stroke-width="2.6"/>',
  fold: '<path d="M4 4l8 8M12 4l-8 8" stroke="currentColor" stroke-width="2.6"/>',
};

/** Badge on a player: colour, symbol and words all say the same thing. */
export function badge(el: HTMLElement, plate: HTMLElement, kind: Signal, text: string, pop = false) {
  for (const k of ['raise', 'call', 'check', 'fold', 'allin']) plate.classList.toggle(`is-${k}`, k === kind);
  const key = `${kind}|${text}`;
  if (el.dataset.key === key && !pop) return;
  el.dataset.key = key;
  el.className = `note ${kind}`;
  el.replaceChildren(...(text ? [MARK[kind] ? svg(`<svg viewBox="0 0 16 16" fill="currentColor" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${MARK[kind]}</svg>`) : '', text] : []));
  if (pop) {
    void el.offsetWidth; // restart the animation
    el.classList.add('pop');
  }
}

export function badgeText(s: Seat, kind: Signal, fmt: (n: number) => string): string {
  if (kind === 'raise') return s.bet ? `${s.last} ${fmt(s.bet)}` : s.last;
  if (kind === 'call') return s.bet ? `Call ${fmt(s.bet)}` : 'Call';
  if (kind === 'allin') return 'All in';
  if (kind === 'fold') return 'Fold';
  return s.last;
}

/** Put every seat's current state on the table without replaying the motion. */
export function settleStage(stage: Stage, g: GameState) {
  const n = g.seats.length;
  const spot = (id: number) => (id - g.hero + n) % n;
  const people: (string | null)[] = Array.from({ length: n }, () => null);
  for (const s of g.seats) people[spot(s.id)] = s.out ? null : s.avatar;
  stage.seatPeople(people);
  const live = g.phase === 'bet' || g.phase === 'draw';
  for (const s of g.seats) stage.signal(spot(s.id), signalOf(s, g.handNo > 0 && s.total + s.hole.length > 0), true);
  stage.turn(live ? spot(g.toAct) : -1);
}

/** Close to the table, big cards reach up to the pot. Keep the text off them. */
export const clearOfHand = (st: Stage, y: number) => (st.people ? Math.min(y, st.heroTop - 22) : y);

/** Amounts sit below the chips, or above them where the cards on the table would cover the text. */
export function placeBet(st: Stage, spot: number, el: HTMLElement) {
  const at = st.layout.bet(spot);
  const b = st.project(at);
  const over = st.people && spot !== 0 && at.y < st.layout.board(2).y;
  el.style.transform = `translate(${b.x}px, ${over ? b.y - 12 : clearOfHand(st, b.y + 15)}px) translate(-50%, ${over ? '-100%' : '0'})`;
}

/** Portrait plates sit on the ring. With people drawn, the name stands above the head. */
export function placePlate(st: Stage, spot: number, el: HTMLElement, width: number) {
  const a = st.plate(spot);
  const edge = st.people ? 34 : 41;
  const x = Math.max(edge, Math.min(width - edge, a.x));
  el.dataset.side = x < 58 ? 'left' : x > width - 58 ? 'right' : '';
  el.style.transform = `translate(${x}px, ${Math.max(st.people ? 58 : 30, a.y)}px) translate(-50%, ${st.people ? '-100%' : '-50%'})`;
}

/** With seven or more people in a row, slide names sideways until none covers another. */
export function spreadPlates(st: Stage, els: HTMLElement[], width: number) {
  if (!st.people || els.length < 6) return;
  const all = els.map((el) => {
    const [, x = '0', y = '0'] = /translate\(([-\d.]+)px, ([-\d.]+)px\)/.exec(el.style.transform) ?? [];
    return { el, x: Number(x), y: Number(y), w: el.offsetWidth + 3 };
  }).sort((a, b) => a.x - b.x);
  const near = (a: { y: number }, b: { y: number }) => Math.abs(a.y - b.y) < 40;
  for (let pass = 0; pass < 4; pass++) {
    all.forEach((p, i) => {
      for (const q of all.slice(0, i)) if (near(p, q)) p.x = Math.max(p.x, q.x + (p.w + q.w) / 2);
      p.x = Math.max(p.w / 2, p.x);
    });
    for (let i = all.length - 1; i >= 0; i--) {
      const p = all[i]!;
      p.x = Math.min(width - p.w / 2, p.x);
      for (const q of all.slice(i + 1)) if (near(p, q)) p.x = Math.min(p.x, q.x - (p.w + q.w) / 2);
    }
  }
  for (const p of all) p.el.style.transform = `translate(${p.x}px, ${p.y}px) translate(-50%, -100%)`;
}

const word = (kind: Signal, t: string) => h('b', { class: `w-${kind}` }, t);

/** One line that answers "what am I facing?" before you look anywhere else. */
export function facing(g: GameState, fmt: (n: number) => string): (Node | string)[] {
  if (g.phase === 'draw') return ['Your draw. Tap cards to swap them.'];
  const here = g.log.filter((e) => e.street === g.street);
  const name = (id: number) => (id === g.hero ? 'You' : g.seats[id]!.name);
  const at = here.map((e) => e.type).lastIndexOf('raise');
  const folded = here.filter((e, i) => e.type === 'fold' && i > at && e.seat !== g.hero).length;
  const tail = folded ? [' ', word('fold', `${folded} folded.`)] : [];
  if (at < 0) {
    if (g.street === 0 && g.currentBet > 0) {
      const callers = here.filter((e) => e.type === 'call').map((e) => name(e.seat));
      return callers.length ? [`${list(callers)} `, word('call', 'called.'), ...tail] : [variantOf(g).family === 'stud' ? 'No raise yet.' : 'No raise yet. Only the blinds are in.', ...tail];
    }
    const checks = here.filter((e) => e.type === 'check').length;
    return [checks ? `${checks === 1 ? 'One player' : `${checks} players`} checked. Your move.` : 'You act first.', ...tail];
  }
  const r = here[at]!;
  const to = Math.max(...g.seats.map((s) => s.bet));
  const raises = here.filter((e) => e.type === 'raise').length;
  const callers = here.slice(at + 1).filter((e) => e.type === 'call' && e.seat !== g.hero).map((e) => name(e.seat));
  const verb = r.allIn ? word('allin', `all in for ${fmt(to)}.`) : word('raise', `${r.toCall === 0 && raises === 1 && (g.street > 0) ? 'bet' : raises > 1 ? 're-raised to' : 'raised to'} ${fmt(to)}.`);
  return [`${name(r.seat)} ${r.allIn ? 'is ' : ''}`, verb, ...(callers.length ? [` ${list(callers)} `, word('call', 'called.')] : []), ...tail];
}
const list = (x: string[]) => (x.length < 2 ? (x[0] ?? '') : `${x.slice(0, -1).join(', ')} and ${x.at(-1)}`);
