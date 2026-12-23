import * as bac from './baccarat';
import * as bj from './blackjack';
import type { HouseCoach } from './coaches';
import * as craps from './craps';
import { bestSpot, edgeOf, type HouseState, nameOf } from './play';
import * as rl from './roulette';
import { staked } from './types';

export type Move = { t: 'bet'; bets: [string, number][] } | { t: 'play'; m: bj.BjMove } | { t: 'insure'; yes: boolean };
export interface HouseAdvice {
  /** Short enough for a button. */
  label: string;
  move: Move;
  short: string;
  reasons: { title: string; text: string }[];
  alternative: { label: string; text: string; move: Move } | null;
  /** Options with their average result per $100. */
  table: { label: string; per100: number }[];
}
const pc = (x: number, d = 2) => `${(x * 100).toFixed(d).replace(/\.?0+$/, '')}%`;
const usd = (x: number) => `$${x.toLocaleString('en-CA', { minimumFractionDigits: x % 1 ? 2 : 0, maximumFractionDigits: 2 })}`;
export const MOVE_NAME: Record<bj.BjMove, string> = { hit: 'Hit', stand: 'Stand', double: 'Double', split: 'Split', surrender: 'Surrender' };
const up = (g: bj.BjState) => ['', 'an ace', 'a 2', 'a 3', 'a 4', 'a 5', 'a 6', 'a 7', 'an 8', 'a 9', 'a ten'][bj.value(g.dealer[0]!)]!;

function size(g: HouseState): number {
  // A small, steady bet: about 2% of the bankroll, and never under the minimum.
  const s = g.seats[0]!;
  const raw = Math.max(g.min, Math.round((s.bank + staked(s)) * 0.02 / g.min) * g.min);
  return Math.min(raw, s.bank, g.max);
}
const bankroll = (g: HouseState, x: number) => {
  const s = g.seats[0]!;
  return `${usd(x)} is about ${pc(x / Math.max(1, s.bank), 0)} of what you have. Small, even bets make your money last longest. No pattern of raising or lowering bets changes the edge.`;
};

export function advise(g: HouseState): HouseAdvice | null {
  if (g.phase === 'done') return null;
  if (g.game === 'blackjack') return blackjack(g);
  if (g.phase !== 'bet') return null;
  return g.game === 'roulette' ? roulette(g) : g.game === 'craps' ? dice(g) : baccarat(g);
}

function blackjack(g: bj.BjState): HouseAdvice | null {
  if (g.phase === 'bet') {
    const x = size(g);
    const e = bj.houseEdge(g.rules);
    const c = bj.hilo(g.seen, g.rules.decks);
    return {
      label: `Bet ${usd(x)}`, move: { t: 'bet', bets: [['main', x]] }, short: 'Pick a bet you can repeat for the whole session.', alternative: null, table: [],
      reasons: [
        { title: 'This table', text: `With perfect play the house keeps about ${pc(e)} of each first bet here. Only your choices during the hand can make that worse.` },
        { title: 'Your money', text: bankroll(g, x) },
        ...(g.seen.length && g.level >= 4 ? [{ title: 'The count', text: `The running count is ${sign(c.running)} with about ${c.left.toFixed(1)} decks left, so the true count is ${sign(Math.round(c.true * 10) / 10)}. ${c.true >= 2 ? 'The shoe is rich in tens and aces. This is when counters raise.' : c.true <= -1 ? 'The shoe is short of tens. This is when counters bet the minimum.' : 'Nothing special yet.'}` }] : []),
      ],
    };
  }
  if (g.phase === 'insure') {
    const ev = bj.insuranceEv(g);
    const p = (ev + 1) / 3;
    return {
      label: ev > 0 ? 'Take insurance' : 'No insurance', move: { t: 'insure', yes: ev > 0 }, short: ev > 0 ? 'Enough tens are left to make it pay.' : 'Insurance is a side bet, and a poor one.',
      reasons: [{ title: 'The price', text: `It pays 2 to 1, so it needs a ten underneath one time in three. Judging by the cards already out, it is there about ${pc(p, 1)} of the time.` }, { title: 'With a blackjack', text: 'Taking even money is the same bet in disguise.' }],
      alternative: null, table: [{ label: 'Insurance', per100: ev * 100 }, { label: 'No insurance', per100: 0 }].sort((a, b) => b.per100 - a.per100),
    };
  }
  if (g.phase !== 'play') return null;
  const L = bj.lines(g);
  const best = L[0]!;
  const h = g.hands[g.turn.seat]![g.turn.hand]!;
  const { total, soft } = bj.count(h.cards);
  const book = new bj.Book(g.rules, bj.mixOf(g.rules, bj.visible(g)));
  const d = book.dealer(bj.value(g.dealer[0]!));
  const dealerBust = d[5]!;
  const bust = book.bust(total, soft);
  const second = L[1]!;
  const gap = best.ev - second.ev;
  const why: Record<bj.BjMove, string> = {
    hit: total < 12 || soft ? 'No card can bust you, so another card is free improvement.' : `Standing on ${total} only wins if the dealer busts. You bust about ${pc(bust, 0)} of the time by drawing, and that is still the smaller loss.`,
    stand: total >= 17 ? 'You are already strong enough. Another card hurts more often than it helps.' : `The dealer is weak and busts about ${pc(dealerBust, 0)} of the time. Let them take the risk.`,
    double: `One more card leaves you strong often enough to want twice the money out there, with the dealer showing ${up(g)}.`,
    split: bj.value(h.cards[0]!) === 1 ? 'Two hands starting with an ace beat one soft 12.' : bj.value(h.cards[0]!) === 8 ? 'Sixteen is the worst total there is. Two eights are two fresh starts.' : 'Two hands starting from this card do better than playing the total.',
    surrender: 'You win this so rarely that giving up half now costs less.',
  };
  const risky: bj.BjMove | undefined = L.slice(1).find((l) => (l.move === 'double' || l.move === 'split' || (l.move === 'hit' && best.move === 'stand')) && best.ev - l.ev < 0.09)?.move;
  return {
    label: MOVE_NAME[best.move], move: { t: 'play', m: best.move }, short: `You have ${soft ? 'soft ' : ''}${total} against ${up(g)}.`,
    reasons: [
      { title: 'Your hand', text: why[best.move] },
      { title: 'The dealer', text: `Showing ${up(g)}, they finish on 17 or 18 about ${pc(d[0]! + d[1]!, 0)} of the time, on 19 to 21 about ${pc(d[2]! + d[3]! + d[4]!, 0)}, and bust about ${pc(dealerBust, 0)}.` },
      { title: 'How close is it?', text: gap < 0.01 ? `Very. ${MOVE_NAME[second.move]} is almost as good.` : `${MOVE_NAME[second.move]} costs about ${usd(Math.round(gap * h.bet * 100) / 100)} more on average with this bet.` },
      ...(best.ev < -0.25 ? [{ title: 'Keep in mind', text: 'You will lose this hand most of the time whatever you do. The right play just loses less.' }] : []),
    ],
    alternative: risky ? { label: MOVE_NAME[risky], move: { t: 'play', m: risky }, text: `${risky === 'hit' ? 'One more card can turn this into a strong hand, or end it.' : 'More money out for a chance at a bigger win.'} On average it gives up about ${usd(Math.round((best.ev - L.find((l) => l.move === risky)!.ev) * h.bet * 100) / 100)}, with bigger swings.` } : null,
    table: L.map((l) => ({ label: MOVE_NAME[l.move], per100: l.ev * 100 })),
  };
}
const sign = (x: number) => (x > 0 ? `+${x}` : String(x));

function roulette(g: rl.RouletteState): HouseAdvice {
  const x = size(g);
  const e = rl.edge('red', g.wheel);
  const N = rl.pockets(g.wheel);
  const same = g.wheel !== 'french';
  const run = g.history.findIndex((n) => rl.colourOf(n) !== rl.colourOf(g.history[0] ?? 0));
  return {
    label: `Red ${usd(x)}`, move: { t: 'bet', bets: [['red', x]] }, short: same ? 'Every normal bet costs the same here, so take the gentlest one.' : 'Even-money bets are half price on this wheel.',
    reasons: [
      { title: 'The price', text: same ? `There are ${N} pockets, but bets pay as if there were 36. That costs ${pc(e)} of every dollar, wherever you put it.` : `When zero comes, even-money bets lose only half. They cost ${pc(e)}, against ${pc(rl.edge('n1', g.wheel))} for everything else.` },
      { title: 'Why even money', text: `It wins about ${pc(18 / N, 0)} of the time, so your balance moves slowly. A single number wins about once in ${N} spins.` },
      ...(g.wheel === 'american' ? [{ title: 'The trap', text: `The five-number basket (0, 00, 1, 2, 3) pays only 6 to 1. It costs ${pc(3 / 38)}, the worst bet on the layout.` }] : []),
      ...(run > 2 ? [{ title: 'About that streak', text: `${rl.colourOf(g.history[0]!) === 'green' ? 'Zero' : rl.colourOf(g.history[0]!)[0]!.toUpperCase() + rl.colourOf(g.history[0]!).slice(1)} has come ${run} times in a row. The next spin does not know that: the chances are the same as ever.` }] : []),
      { title: 'Your money', text: bankroll(g, x) },
    ],
    alternative: { label: `Six numbers ${usd(x)}`, move: { t: 'bet', bets: [[rl.inside(13, 14, 15, 16, 17, 18), x]] }, text: `Pays 5 to 1 and wins about ${pc(6 / N, 0)} of the time. ${same ? 'It costs exactly the same on average, with much bigger swings.' : `It costs ${pc(rl.edge('n1', g.wheel))} on average, twice the price of red.`}` },
    table: (['red', 'd1', rl.inside(13, 14, 15, 16, 17, 18), 'n17', ...(g.wheel === 'american' ? [rl.inside(0, 1, 2, 3, 37)] : [])] as string[]).map((s) => ({ label: rl.spotName(s), per100: -edgeOf(g, s) * 100 })),
  };
}

function dice(g: craps.CrapsState): HouseAdvice {
  const s = g.seats[0]!;
  const b = s.bets;
  const x = size(g);
  const table = ['odds', 'dpass', 'pass', 'p6', 'p5', 'field', 'p4', 'h6', 'any7'].map((k) => ({ label: craps.spotName(k), per100: -craps.edge(k, g.rules) * 100 }));
  const alt = { label: `Place 6 for ${usd(Math.max(6, Math.ceil(x / 6) * 6))}`, move: { t: 'bet', bets: [['p6', Math.max(6, Math.ceil(x / 6) * 6)]] } as Move, text: `Wins when 6 comes before 7, and pays 7 to 6. It costs ${pc(craps.edge('p6', g.rules))}, close to the line bet, and gives you more to cheer for. Bet it in multiples of $6.` };
  if (g.point && b.pass) {
    const room = b.pass * craps.maxOdds(g.rules, g.point) - (b.odds ?? 0);
    const [w, l] = craps.TRUE_ODDS[g.point];
    if (room >= 1 && s.bank >= 1) {
      const y = Math.min(room, s.bank, Math.max(b.pass, x));
      return {
        label: `Odds ${usd(y)}`, move: { t: 'bet', bets: [['odds', y]] }, short: 'The one bet in the building with no house edge.',
        reasons: [
          { title: 'Why it is free', text: `Against ${g.point}, a seven comes first ${6} ways to ${craps.WAYS[g.point]}. Odds pay ${w} to ${l}, exactly that price.` },
          { title: 'What it does', text: `You already paid for the line bet. Money behind it costs nothing on average. It does make the swings bigger, so take what you are comfortable with.` },
        ], alternative: alt, table,
      };
    }
  }
  if (g.point) return {
    label: 'Roll', move: { t: 'bet', bets: [] }, short: b.pass || b.dpass ? 'You are set. Let the dice go.' : 'Wait for the next come-out roll, or bet Come.',
    reasons: [{ title: 'Where you stand', text: `The point is ${g.point}. It comes before a seven about ${pc(craps.WAYS[g.point]! / (craps.WAYS[g.point]! + 6), 0)} of the time.` }, { title: 'The middle of the table', text: `Hardways and one-roll bets are where the house earns its living. Any seven costs ${pc(craps.edge('any7', g.rules))}.` }], alternative: alt, table,
  };
  if (b.pass || b.dpass) return { label: 'Roll', move: { t: 'bet', bets: [] }, short: 'Your line bet is down. That is all you need.', reasons: [{ title: 'On the first roll', text: b.pass ? 'Seven or eleven wins at once: 8 ways in 36. Two, three or twelve loses: 4 ways.' : 'Two or three wins at once, twelve is a draw, and seven or eleven loses.' }], alternative: alt, table };
  return {
    label: `Pass line ${usd(x)}`, move: { t: 'bet', bets: [['pass', x]] }, short: `A cheap bet at ${pc(craps.edge('pass', g.rules))}, and it opens the free odds.`,
    reasons: [
      { title: 'The price', text: `Pass costs ${pc(craps.edge('pass', g.rules))}. Don’t pass is a hair cheaper at ${pc(craps.edge('dpass', g.rules))}, but you cheer against the table. Either is a good choice.` },
      { title: 'What comes next', text: 'Once there is a point, add odds behind your bet. Those cost nothing on average.' },
      { title: 'Your money', text: bankroll(g, x) },
    ], alternative: alt, table,
  };
}

function baccarat(g: bac.BacState): HouseAdvice {
  const x = size(g);
  const best = bestSpot(g) as bac.BacSpot;
  const other = best === 'banker' ? 'player' : 'banker';
  const o = bac.odds(g.rules.decks);
  const run = g.history.findIndex((w) => w !== g.history[0]);
  return {
    label: `${bac.SPOT_NAME[best]} ${usd(x)}`, move: { t: 'bet', bets: [[best, x]] }, short: `The cheapest bet here at ${pc(edgeOf(g, best))}.`,
    reasons: [
      { title: 'The price', text: `Banker wins ${pc(o.banker, 1)} of hands, Player ${pc(o.player, 1)}, and ${pc(o.tie, 1)} are ties. ${g.rules.banker === 'five' ? 'Banker pays 5% less to make up for it, and is still slightly better.' : 'With no commission, a banker win on 6 pays only half. That makes Player the better bet on this table.'}` },
      { title: 'Stay away from', text: `Tie costs ${pc(edgeOf(g, 'tie'))}${g.rules.pairs ? `, and pairs cost ${pc(edgeOf(g, 'ppair'))}` : ''}.` },
      ...(run > 2 ? [{ title: 'About that streak', text: `${bac.SPOT_NAME[g.history[0]!]} has come ${run} times in a row. The scoreboard is fun to watch and tells you nothing about the next hand.` }] : []),
      { title: 'Your money', text: bankroll(g, x) },
    ],
    alternative: { label: `${bac.SPOT_NAME[other]} ${usd(x)}`, move: { t: 'bet', bets: [[other, x]] }, text: `Costs ${pc(edgeOf(g, other))} instead of ${pc(edgeOf(g, best))}. That is a few cents on a $20 bet, so follow your heart.` },
    table: (['banker', 'player', 'tie', ...(g.rules.pairs ? ['ppair'] : [])] as bac.BacSpot[]).map((s) => ({ label: bac.SPOT_NAME[s], per100: -edgeOf(g, s) * 100 })).sort((a, b) => b.per100 - a.per100),
  };
}

// --- Marking ---------------------------------------------------------------------------------------
export type Grade = 'best' | 'good' | 'inaccuracy' | 'mistake' | 'blunder';
export interface HouseMark {
  round: number;
  kind: 'play' | 'bet' | 'question';
  what: string;
  better: string;
  grade: Grade;
  accuracy: number;
  /** Average cost in dollars. */
  cost: number;
}
const gradeFor = (loss: number, cut: [number, number, number, number]): Grade => (loss <= cut[0] ? 'best' : loss <= cut[1] ? 'good' : loss <= cut[2] ? 'inaccuracy' : loss <= cut[3] ? 'mistake' : 'blunder');

export function markPlay(g: bj.BjState, m: bj.BjMove): HouseMark {
  const L = bj.lines(g);
  const h = g.hands[g.turn.seat]![g.turn.hand]!;
  const loss = L[0]!.ev - L.find((l) => l.move === m)!.ev;
  const { total, soft } = bj.count(h.cards);
  return { round: g.round, kind: 'play', what: `${MOVE_NAME[m]} on ${soft ? 'soft ' : ''}${total} against ${up(g)}`, better: MOVE_NAME[L[0]!.move], grade: gradeFor(loss, [0.004, 0.025, 0.08, 0.2]), accuracy: Math.round(100 * Math.exp(-5 * Math.max(0, loss - 0.004))), cost: Math.round(loss * h.bet * 100) / 100 };
}
export function markInsurance(g: bj.BjState, yes: boolean): HouseMark {
  const ev = bj.insuranceEv(g);
  const loss = yes ? Math.max(0, -ev) : Math.max(0, ev);
  return { round: g.round, kind: 'play', what: yes ? 'Took insurance' : 'Declined insurance', better: ev > 0 ? 'Take it' : 'Decline it', grade: gradeFor(loss, [0.004, 0.025, 0.06, 0.15]), accuracy: Math.round(100 * Math.exp(-6 * loss)), cost: Math.round(loss * (g.seats[0]!.bets.main ?? 0) * 50) / 100 };
}
/** Judge the money put down this round: what it costs on average, and how much of the bankroll is at risk. */
export function markBets(g: HouseState, fresh: Record<string, number>): HouseMark | null {
  const list = Object.entries(fresh).filter(([, x]) => x > 0);
  const stake = list.reduce((a, [, x]) => a + x, 0);
  if (!stake) return null;
  const s = g.seats[0]!;
  const cost = list.reduce((a, [k, x]) => a + x * edgeOf(g, k), 0);
  const base = g.game === 'craps' ? craps.edge('dpass', g.rules) : edgeOf(g, bestSpot(g));
  const extra = g.game === 'blackjack' ? 0 : Math.max(0, cost / stake - base);
  let grade = gradeFor(extra, [0.0035, 0.015, 0.045, 0.095]);
  let accuracy = Math.round(100 * Math.exp(-9 * Math.max(0, extra - 0.0035)));
  const worst = list.sort((a, b) => edgeOf(g, b[0]) * b[1] - edgeOf(g, a[0]) * a[1])[0]!;
  const share = stake / Math.max(1, s.bank + staked(s));
  let better = extra > 0.0035 ? `Skip ${nameOf(g, worst[0])}: it costs ${pc(edgeOf(g, worst[0]))}` : 'Nothing cheaper here';
  let what = list.length === 1 ? `${nameOf(g, worst[0])} for ${usd(stake)}` : `${list.length} bets for ${usd(stake)}`;
  if (share > 0.25 && stake > g.min) {
    const cap: Grade = share > 0.5 ? 'mistake' : 'inaccuracy';
    if (['best', 'good', ...(cap === 'mistake' ? ['inaccuracy'] : [])].includes(grade)) {
      grade = cap;
      better = 'A smaller share of your bankroll';
      what += `, ${pc(share, 0)} of your bankroll`;
    }
    accuracy = Math.min(accuracy, share > 0.5 ? 45 : 70);
  }
  return { round: g.round + 1, kind: 'bet', what, better, grade, accuracy, cost: Math.round(cost * 100) / 100 };
}
export const pickVoice = (c: HouseCoach, k: keyof HouseCoach['voice'], n: number) => c.voice[k][Math.abs(n) % c.voice[k].length]!;
