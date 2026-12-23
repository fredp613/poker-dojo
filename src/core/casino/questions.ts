/**
 * The dealer's questions: what a croupier has to know. These are what you can actually get better at
 * in games of chance, so they carry the rating in roulette, craps and baccarat.
 */
import { cardToString, SUIT_GLYPHS } from '../cards';
import type { Rng } from '../rng';
import * as bac from './baccarat';
import * as bj from './blackjack';
import * as craps from './craps';
import type { HouseState } from './play';
import * as rl from './roulette';

export interface Question {
  prompt: string;
  options: string[];
  answer: number;
  why: string;
}
const usd = (x: number) => `$${x.toLocaleString('en-CA', { minimumFractionDigits: x % 1 ? 2 : 0, maximumFractionDigits: 2 })}`;
const glyph = (c: number) => {
  const s = cardToString(c);
  return `${s[0] === 'T' ? '10' : s[0]}${SUIT_GLYPHS[c & 3]}`;
};
const oneOf = <T>(rng: Rng, a: readonly T[]): T => a[rng.int(a.length)]!;

/** Mix the right answer in with three wrong ones. */
function build(rng: Rng, prompt: string, right: string, wrong: string[], why: string): Question {
  const others = rng.shuffle([...new Set(wrong)].filter((w) => w !== right)).slice(0, 3);
  const options = rng.shuffle([right, ...others]);
  return { prompt, options, answer: options.indexOf(right), why };
}
const money = (rng: Rng, prompt: string, x: number, near: number[], why: string) => build(rng, prompt, usd(x), [...near, x * 2, x + 5, Math.max(1, x - 5), x * 1.5].filter((n) => n > 0 && Math.abs(n - x) > 1e-9).map(usd), why);
const yesNo = (prompt: string, yes: boolean, a: string, b: string, why: string): Question => ({ prompt, options: [a, b], answer: yes ? 0 : 1, why });

export function ask(g: HouseState, rng: Rng): Question {
  const pool = POOL[g.game] as ((g: HouseState, rng: Rng) => Question)[][];
  // Mostly this level's questions, sometimes an easier one.
  const at = Math.max(0, Math.min(pool.length, g.level) - 1 - (rng.next() < 0.25 ? 1 : 0));
  return oneOf(rng, pool[at]!)(g, rng);
}

// --- Roulette ---------------------------------------------------------------------------------------
type R = (g: rl.RouletteState, rng: Rng) => Question;
const INSIDE = [['a number straight up', 35], ['a split', 17], ['a street', 11], ['a corner', 8], ['a six line', 5]] as const;
const payout = (chips: number[]): R => (_g, rng) => {
  const [name, k] = oneOf(rng, INSIDE);
  const x = oneOf(rng, chips);
  return money(rng, `${usd(x)} on ${name} wins. How much is paid, not counting the stake?`, x * k, INSIDE.map(([, j]) => x * j), `${name[0]!.toUpperCase()}${name.slice(1)} pays ${k} to 1: ${usd(x)} times ${k} is ${usd(x * k)}.`);
};
const colour: R = (_g, rng) => {
  const n = 1 + rng.int(36);
  const c = rl.colourOf(n);
  return yesNo(`What colour is ${n}?`, c === 'red', 'Red', 'Black', `${n} is ${c}. From 1 to 10 and 19 to 28, odd numbers are red. In the other two groups, even numbers are.`);
};
const dozen: R = (_g, rng) => {
  const n = 1 + rng.int(36);
  const right = ['First', 'Second', 'Third'][Math.ceil(n / 12) - 1]!;
  const col = ['Third', 'First', 'Second'][n % 3]!;
  return rng.next() < 0.5 ? build(rng, `Which dozen is ${n} in?`, right, ['First', 'Second', 'Third'], `${n} is between ${Math.ceil(n / 12) * 12 - 11} and ${Math.ceil(n / 12) * 12}.`)
    : build(rng, `Which column is ${n} in?`, col, ['First', 'Second', 'Third'], `Multiples of three make the third column. ${n} is in the ${col.toLowerCase()}.`);
};
const chance: R = (g, rng) => {
  const N = rl.pockets(g.wheel);
  const [name, k] = oneOf(rng, [['one number', 1], ['a corner', 4], ['a dozen', 12], ['red', 18]] as const);
  const p = (x: number) => `${((100 * x) / N).toFixed(1)}%`;
  return build(rng, `How often does ${name} win on this wheel?`, p(k), [p(k + 1), p(k * 2), p(k / 2), p(k + 3)], `${k} of the ${N} pockets: ${p(k)}.`);
};
const beside: R = (g, rng) => {
  const ring = rl.WHEELS[g.wheel];
  const i = rng.int(ring.length);
  const n = ring[i]!;
  const right = ring[(i + 1) % ring.length]!;
  return build(rng, `On the wheel, which number sits next to ${rl.pocketName(n)}?`, rl.pocketName(right), [5, 11, 17, 23].map((k) => rl.pocketName(ring[(i + k) % ring.length]!)), `${rl.pocketName(ring[(i - 1 + ring.length) % ring.length]!)}, ${rl.pocketName(n)}, ${rl.pocketName(right)}: that is how they run on this wheel.`);
};
const calls: R = (_g, rng) => {
  const [name, n] = oneOf(rng, [['Neighbours of zero', 9], ['Thirds of the wheel', 6], ['Orphans', 5]] as const);
  return build(rng, `How many chips does “${name}” take?`, String(n), ['4', '5', '6', '7', '9', '12'], `${name} is ${n} chips${n === 9 ? ': two each on 0-2-3 and the 25-29 corner, one on five splits' : n === 6 ? ', one on each of six splits' : ', number 1 and four splits'}.`);
};
const edgeR: R = (g, rng) => {
  const N = rl.pockets(g.wheel);
  const e = (x: number) => `${(x * 100).toFixed(1)}%`;
  return build(rng, 'What does an ordinary bet cost on this wheel, on average?', e((N - 36) / N), [e(1 / 37), e(2 / 38), e(3 / 39), e(1.35 / 100), e(0.1)], `${N} pockets paid as if there were 36: ${N - 36} in ${N}.`);
};
const combo = (parts: number): R => (_g, rng) => {
  const set = rng.shuffle([...INSIDE]).slice(0, parts).map(([name, k]) => ({ name, k, n: 1 + rng.int(4) }));
  const x = set.reduce((a, s) => a + s.k * s.n, 0);
  return build(rng, `One number hits with ${set.map((s) => `${s.n} ${s.n === 1 ? 'chip' : 'chips'} on ${s.name}`).join(', ')}. How many chips are paid?`, String(x), [x + set[0]!.k, x - set.at(-1)!.k, x + 10, x - 10, x + 1].filter((v) => v > 0).map(String), `${set.map((s) => `${s.n} × ${s.k}`).join(' + ')} = ${x}.`);
};
const basket: R = (g, rng) => (g.wheel === 'american' ? build(rng, 'Which bet on this layout is worse than all the others?', 'The five-number basket', ['A single number', 'Red', 'A dozen', 'A corner'], 'It covers 5 pockets and pays only 6 to 1, which costs 7.9%. Everything else costs 5.3%.') : combo(2)(g, rng));

// --- Craps ---------------------------------------------------------------------------------------------
type C = (g: craps.CrapsState, rng: Rng) => Question;
const ways: C = (_g, rng) => {
  const t = 2 + rng.int(11);
  return build(rng, `How many of the 36 rolls make ${t}?`, String(craps.WAYS[t]), ['1', '2', '3', '4', '5', '6'], `${craps.WAYS[t]}. Seven has six ways, and each step away from it loses one.`);
};
const comeOut: C = (_g, rng) => {
  const t = oneOf(rng, [2, 3, 7, 11, 12, 4, 6, 8, 9]);
  const r = t === 7 || t === 11 ? 'It wins' : t === 2 || t === 3 || t === 12 ? 'It loses' : 'It waits: that is the point';
  return build(rng, `First roll of the shooter: ${t}. What happens to the pass line?`, r, ['It wins', 'It loses', 'It waits: that is the point'], t === 7 || t === 11 ? 'Seven and eleven are natural winners on the come-out.' : t < 4 || t === 12 ? 'Two, three and twelve are craps, and lose at once.' : `${t} becomes the point. It must come again before a seven.`);
};
const oddsPay = (sizes: number[]): C => (_g, rng) => {
  const p = oneOf(rng, craps.POINTS);
  const [w, l] = craps.TRUE_ODDS[p];
  const x = oneOf(rng, sizes) * l;
  return money(rng, `The point is ${p}. ${usd(x)} in pass line odds wins. What do the odds pay?`, (x * w) / l, [x, x * 2, (x * 3) / 2, (x * 6) / 5, (x * 7) / 5], `Odds on ${p} pay ${w} to ${l}: ${usd(x)} earns ${usd((x * w) / l)}.`);
};
const placePay = (mult: number[]): C => (_g, rng) => {
  const p = oneOf(rng, craps.POINTS);
  const [w, l] = p === 6 || p === 8 ? [7, 6] : p === 5 || p === 9 ? [7, 5] : [9, 5];
  const x = oneOf(rng, mult) * l;
  return money(rng, `A ${usd(x)} place bet on ${p} wins. What does it pay?`, (x * w) / l, [x, x + 1, (x * 6) / 5, (x * 3) / 2, x * 2], `Place ${p} pays ${w} to ${l}: ${usd((x * w) / l)}.`);
};
const cheapest: C = (g, rng) => {
  const all = ['pass', 'p6', 'p5', 'field', 'p4', 'h6', 'any7', 'yo'];
  const set = rng.shuffle(all).slice(0, 4).sort((a, b) => craps.edge(a, g.rules) - craps.edge(b, g.rules));
  return build(rng, 'Which of these costs you least on average?', craps.spotName(set[0]!), set.map(craps.spotName), set.map((s) => `${craps.spotName(s)} ${(craps.edge(s, g.rules) * 100).toFixed(1)}%`).join(', '));
};
const capOdds: C = (g, rng) => {
  const p = oneOf(rng, craps.POINTS);
  const x = oneOf(rng, [5, 10, 15, 25]);
  const m = craps.maxOdds(g.rules, p);
  return money(rng, `${usd(x)} on the pass line and the point is ${p}. What are the most odds you may take here?`, x * m, [x * 2, x * 3, x * 4, x * 5, x * 10], `${m} times the line bet on ${p}: ${usd(x * m)}.`);
};
const layPay: C = (_g, rng) => {
  const p = oneOf(rng, craps.POINTS);
  const [w, l] = craps.TRUE_ODDS[p];
  const x = oneOf(rng, [10, 20, 30]) * w;
  return money(rng, `The point is ${p}. A don’t pass player lays ${usd(x)} in odds, and a seven rolls. What does it pay?`, (x * l) / w, [x, x * 2, x / 2, (x * 2) / 3, (x * 5) / 6], `Laying odds against ${p} pays ${l} to ${w}: ${usd((x * l) / w)}.`);
};
const crapsCombo: C = (_g, rng) => {
  const line = oneOf(rng, [10, 15, 25]);
  const p = oneOf(rng, [6, 8] as const);
  const o = oneOf(rng, [20, 30, 50]);
  const hard = 5 * (1 + rng.int(2));
  const x = line + (o * 6) / 5 + hard * 9;
  return money(rng, `Point ${p}, and it comes the hard way. ${usd(line)} pass, ${usd(o)} odds, ${usd(hard)} on hard ${p}. Total paid?`, x, [x - line, x + line, line + o + hard * 9, x - hard, x + hard], `${usd(line)} + ${usd((o * 6) / 5)} + ${usd(hard * 9)} = ${usd(x)}.`);
};

// --- Baccarat -------------------------------------------------------------------------------------------
type B = (g: bac.BacState, rng: Rng) => Question;
const hand = (rng: Rng, n: number) => Array.from({ length: n }, () => rng.int(52));
const digits = ['0', '1', '2', '3', '4', '5', '6', '7', '8', '9'];
const totalOf = (n: number): B => (_g, rng) => {
  const cs = hand(rng, n);
  const t = bac.total(cs);
  const sum = cs.reduce((a, c) => a + bac.value(c), 0);
  return build(rng, `What does ${cs.map(glyph).join(' ')} count?`, String(t), [String((t + 1) % 10), String((t + 9) % 10), String((t + 5) % 10), ...digits], `${cs.map((c) => bac.value(c)).join(' + ')} = ${sum}${sum > 9 ? `, and only the last digit counts: ${t}` : ''}.`);
};
const commission: B = (_g, rng) => {
  const x = 20 * (1 + rng.int(20));
  return money(rng, `Banker wins with ${usd(x)} on it. What is paid after 5% commission?`, x * 0.95, [x, x * 0.9, x * 1.05, x * 0.5, x - 5], `${usd(x)} less ${usd(x * 0.05)} is ${usd(x * 0.95)}.`);
};
const playerDraws: B = (_g, rng) => {
  const t = rng.int(10);
  return build(rng, `The Player hand counts ${t} on two cards, and Banker has 6. What does Player do?`, t >= 8 ? 'Nothing: a natural ends it' : t >= 6 ? 'Stands' : 'Draws', ['Draws', 'Stands', 'Nothing: a natural ends it'], 'Player draws on 0 to 5 and stands on 6 or 7. Eight and nine end the hand.');
};
const bankerRule = (full: boolean): B => (_g, rng) => {
  const b = full ? 3 + rng.int(4) : oneOf(rng, [0, 1, 2, 5, 6, 7]);
  const third = !full && rng.next() < 0.5 ? null : rng.int(10);
  const yes = bac.bankerDraws(b, third);
  const why = third === null ? 'When Player stands, Banker draws on 0 to 5 and stands on 6 or 7.' : b <= 2 ? 'Banker always draws on 0, 1 or 2.' : b === 7 ? 'Banker always stands on 7.' : `Banker with ${b} draws when Player’s third card is ${['', '', '', 'anything but 8', '2 to 7', '4 to 7', '6 or 7'][b]}.`;
  return yesNo(`Banker has ${b}. ${third === null ? 'Player stood.' : `Player’s third card was worth ${third}.`} Does Banker draw?`, yes, 'Draws', 'Stands', why);
};
const halfSix: B = (_g, rng) => {
  const x = 10 * (1 + rng.int(20));
  const six = rng.next() < 0.6;
  return money(rng, `No commission. Banker wins with ${six ? '6' : '7'}, and you had ${usd(x)} on it. What is paid?`, six ? x / 2 : x, [x, x / 2, x * 0.95, x * 2], six ? 'Banker wins on 6 pay half on this table.' : 'Even money: only a win on 6 pays half.');
};
const bacEdge: B = (g, rng) => {
  const spots = ['banker', 'player', 'tie', 'ppair'] as const;
  const best = [...spots].sort((a, b) => bac.edge(a, g.rules) - bac.edge(b, g.rules));
  const worst = rng.next() < 0.5;
  const right = worst ? best.at(-1)! : best[0]!;
  return build(rng, worst ? 'Which bet costs the most here?' : 'Which bet costs the least here?', bac.SPOT_NAME[right], spots.map((s) => bac.SPOT_NAME[s]), best.map((s) => `${bac.SPOT_NAME[s]} ${(bac.edge(s, g.rules) * 100).toFixed(2)}%`).join(', '));
};

// --- Blackjack ------------------------------------------------------------------------------------------
type J = (g: bj.BjState, rng: Rng) => Question;
const natural: J = (g, rng) => {
  const x = 5 * (1 + rng.int(12));
  return money(rng, `A ${usd(x)} blackjack at this table. What does it pay?`, x * g.rules.natural, [x, x * 1.2, x * 2, x * 1.5], `It pays ${g.rules.natural === 1.5 ? '3 to 2' : '6 to 5'}: ${usd(x * g.rules.natural)}.`);
};
const softOrHard: J = (_g, rng) => {
  const cs = [48 + rng.int(4), rng.int(36), ...(rng.next() < 0.5 ? [rng.int(48)] : [])];
  const c = bj.count(cs);
  const right = c.total > 21 ? 'Bust' : `${c.soft ? 'Soft' : 'Hard'} ${c.total}`;
  return build(rng, `What is ${cs.map(glyph).join(' ')}?`, right, [`${c.soft ? 'Hard' : 'Soft'} ${c.total}`, `Hard ${Math.max(4, c.total - 10)}`, `Soft ${Math.min(21, c.total + 1)}`, `Hard ${c.total + 1}`], c.soft ? 'The ace still counts 11, so the hand is soft.' : 'The ace has to count 1, so the hand is hard.');
};
const dealerDoes: J = (g, rng) => {
  const t = oneOf(rng, [15, 16, 17, 18]);
  const soft = t >= 17 && rng.next() < 0.6;
  const yes = t < 17 || (t === 17 && soft && g.rules.h17);
  return yesNo(`The dealer has ${soft ? 'soft ' : ''}${t}. What now?`, yes, 'Draws', 'Stands', `The dealer draws to 16${g.rules.h17 ? ' and on soft 17 at this table' : ' and stands on every 17 at this table'}.`);
};
const insCost: J = (_g, rng) => {
  const x = 10 * (1 + rng.int(10));
  return money(rng, `Your bet is ${usd(x)}. You insure, and the dealer has blackjack. What does the insurance pay?`, x, [x / 2, x * 2, x * 1.5], `Insurance is half the bet, ${usd(x / 2)}, and pays 2 to 1: ${usd(x)}. It covers the lost bet exactly.`);
};
const bustChance: J = (_g, rng) => {
  const t = 12 + rng.int(5);
  const p = (k: number) => `${Math.round((100 * k) / 13)}%`;
  const k = t - 8;
  return build(rng, `You hit a hard ${t}. About how often do you bust?`, p(k), [p(k + 1), p(k - 1), p(k + 2), p(k - 2)], `${k} of the 13 ranks take you over 21: about ${p(k)}.`);
};
const runCount = (n: number): J => (_g, rng) => {
  const cs = hand(rng, n);
  const c = bj.hilo(cs, 1).running;
  const f = (x: number) => (x > 0 ? `+${x}` : String(x));
  return build(rng, `Hi-lo count for ${cs.map(glyph).join(' ')}?`, f(c), [f(c + 1), f(c - 1), f(c + 2), f(c - 2)], `Two to six are +1, seven to nine are 0, tens and aces are −1: ${f(c)}.`);
};
const liveCount: J = (g, rng) => {
  if (g.seen.length < 8) return runCount(6)(g, rng);
  const c = bj.hilo(g.seen, g.rules.decks).running;
  const f = (x: number) => (x > 0 ? `+${x}` : String(x));
  return build(rng, 'Without looking back: what is the running count of this shoe?', f(c), [f(c + 1), f(c - 1), f(c + 3), f(c - 3), f(-c)], `Counting every card since the shuffle, it stands at ${f(c)}.`);
};
const trueCount: J = (_g, rng) => {
  const left = 2 + rng.int(4);
  const t = oneOf(rng, [-3, -2, 1, 2, 3, 4]);
  const f = (x: number) => (x > 0 ? `+${x}` : String(x));
  return build(rng, `Running count ${f(t * left)}, with ${left} decks left. What is the true count?`, f(t), [f(t * left), f(t + 1), f(t - 1), f(t * 2)], `Divide by the decks left: ${f(t * left)} ÷ ${left} = ${f(t)}.`);
};

const POOL: { roulette: R[][]; craps: C[][]; baccarat: B[][]; blackjack: J[][] } = {
  roulette: [[colour, dozen, payout([1, 2])], [payout([2, 5, 10]), chance, dozen], [beside, calls, payout([5, 15, 25])], [combo(2), basket, edgeR, beside], [combo(3), combo(4), beside, edgeR]],
  craps: [[comeOut, ways], [ways, oddsPay([5, 10]), placePay([1, 2])], [oddsPay([10, 15, 25]), placePay([2, 3, 5]), capOdds, cheapest], [placePay([4, 7, 9]), layPay, cheapest], [crapsCombo, layPay, oddsPay([35, 45, 75]), placePay([11, 13, 17])]],
  baccarat: [[totalOf(2), playerDraws], [totalOf(3), commission, playerDraws], [halfSix, bankerRule(false), bacEdge], [bankerRule(false), bankerRule(true), commission], [bankerRule(true), bankerRule(true), bacEdge]],
  blackjack: [[natural, dealerDoes, softOrHard], [softOrHard, insCost, bustChance], [bustChance, dealerDoes, insCost], [runCount(5), runCount(7), liveCount], [trueCount, liveCount, runCount(9)]],
};
