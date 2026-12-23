/**
 * What the regulars are known for at each table. They play their systems honestly, so you can watch
 * for yourself how each one works out. None of them changes the odds.
 */
import type { Tone } from '../mind';
import type { Rng } from '../rng';
import * as bac from './baccarat';
import * as bj from './blackjack';
import * as craps from './craps';
import { bet, type HouseState } from './play';
import * as rl from './roulette';
import type { HouseId } from './types';

export interface Special {
  title: string;
  about: string;
  /** What the maths says about it. */
  truth: string;
  plan: string;
}
export const SPECIALS: Record<HouseId, Record<string, Special>> = {
  blackjack: {
    dot: { title: 'The memoriser', about: 'Knows the chart by heart and never strays from it.', truth: 'As good as it gets without counting.', plan: 'book' },
    remy: { title: 'The splitter', about: 'Splits every pair he is dealt. Two is company.', truth: 'Splitting tens turns 20, a winner, into two maybes.', plan: 'splitter' },
    sunny: { title: 'The doubler', about: 'Doubles anything from 8 to 11, whatever the dealer shows.', truth: 'Right against weak cards, costly against a ten.', plan: 'doubler' },
    walt: { title: 'The counter', about: 'Listens to the shoe and raises when it is in tune.', truth: 'The one system that works, a little, on a deep shoe.', plan: 'counter' },
    noor: { title: 'The mimic', about: 'Plays exactly like the dealer. If the rules suit the house, they suit her.', truth: 'Costs over 5%: when both bust, the dealer keeps the money.', plan: 'mimic' },
    gus: { title: 'The gut player', about: 'Hits until it feels right. It rarely feels right.', truth: 'His gut is not on commission, but the house is.', plan: 'gut' },
    ines: { title: 'The surgeon', about: 'Clean decisions, no hesitation, always by the book.', truth: 'Exactly right.', plan: 'book' },
    kofi: { title: 'The insured', about: 'Buys insurance every single time.', truth: 'Pays about 7% on that side bet with a fresh shoe.', plan: 'insurance' },
    bea: { title: 'The presser', about: 'Doubles her bet after every win.', truth: 'Same edge, with a wilder ride.', plan: 'press' },
    lars: { title: 'The careful one', about: 'Never risks busting. Stands on 12 against anything.', truth: 'Costs nearly 4%: the dealer does not bust that often.', plan: 'neverbust' },
  },
  roulette: {
    dot: { title: 'Birthdays', about: 'Backs the dates of everyone she has ever loved.', truth: 'As good as any other numbers.', plan: 'birthdays' },
    remy: { title: 'Rouge', about: 'Red. Always red. It suits him.', truth: 'Same price as black.', plan: 'red' },
    sunny: { title: 'Hot numbers', about: 'Rides whatever has come up lately, like a wave.', truth: 'The wheel has no waves.', plan: 'hot' },
    walt: { title: 'Thirds man', about: 'Two dozens at a time, for a steady tune.', truth: 'Wins two in three, and the third takes it back.', plan: 'dozens' },
    noor: { title: 'Corner office', about: 'Four numbers at a time, always the same argument.', truth: 'Eight to one, at the usual price.', plan: 'corners' },
    gus: { title: 'Doubles up', about: 'Doubles his bet after every loss until he wins.', truth: 'Works right up to the table limit. Then it really does not.', plan: 'martingale' },
    ines: { title: 'Flat better', about: 'One chip, one colour, no drama.', truth: 'The gentlest way to play.', plan: 'red' },
    kofi: { title: 'The auditor', about: 'Bets on whatever is overdue, and has a spreadsheet to prove it.', truth: 'Nothing is ever overdue.', plan: 'cold' },
    bea: { title: 'Neighbours', about: 'Picks a slice of the wheel and squeezes.', truth: 'A nice picture, at the usual price.', plan: 'neighbours' },
    lars: { title: 'Zero', about: 'Bets on zero. It is quiet there.', truth: 'Zero is a number like the rest.', plan: 'zero' },
  },
  craps: {
    dot: { title: 'Line and odds', about: 'Pass line with full odds. Nothing else.', truth: 'About the best you can do in a casino.', plan: 'odds' },
    remy: { title: 'The romantic', about: 'Loves the hard ways. Of course he does.', truth: 'Costs 9 to 11%. Love hurts.', plan: 'hard' },
    sunny: { title: 'Come one, come all', about: 'A come bet on every roll until the board is full.', truth: 'Cheap bets, and one seven clears them all.', plan: 'come' },
    walt: { title: 'Sixes and eights', about: 'Places the two that come most often.', truth: 'A fair 1.5%.', plan: 'sixeight' },
    noor: { title: 'The dark side', about: 'Bets against the shooter, and looks them in the eye.', truth: 'A hair cheaper than the pass line.', plan: 'dark' },
    gus: { title: 'Any seven', about: 'Calls the seven, loudly, every time he is losing.', truth: 'Costs 16.7%, the worst bet here.', plan: 'seven' },
    ines: { title: 'Steady hand', about: 'Pass line, single odds, same size all night.', truth: 'Calm and cheap.', plan: 'odds' },
    kofi: { title: 'Field worker', about: 'Seven numbers win in the field. He has counted.', truth: 'Those seven are the ones that come least.', plan: 'field' },
    bea: { title: 'Iron cross', about: 'Covers everything but the seven.', truth: 'Wins often, until the seven that pays for it all.', plan: 'cross' },
    lars: { title: 'Eleven', about: 'Calls “yo” to the sea.', truth: 'The sea charges 11%.', plan: 'yo' },
  },
  baccarat: {
    dot: { title: 'Banker, always', about: 'Has not changed her bet since 1987.', truth: 'The cheapest habit in the room.', plan: 'banker' },
    remy: { title: 'Tie hunter', about: 'Waits for the perfect match.', truth: 'It costs over 14% to wait.', plan: 'tie' },
    sunny: { title: 'Streak rider', about: 'Bets on whatever won last.', truth: 'Streaks happen. You cannot see them coming.', plan: 'streak' },
    walt: { title: 'The zigzag', about: 'Bets on whatever lost last.', truth: 'Same odds as the streak riders beside him.', plan: 'chop' },
    noor: { title: 'Player’s advocate', about: 'Always sides with the Player.', truth: 'Only slightly dearer than Banker.', plan: 'player' },
    gus: { title: 'Doubles up', about: 'Banker, and twice as much after each loss.', truth: 'Small wins, then one very bad evening.', plan: 'martingale' },
    ines: { title: 'By the numbers', about: 'Banker, flat, no side bets.', truth: 'Exactly right.', plan: 'banker' },
    kofi: { title: 'The bookkeeper', about: 'Records every hand and bets on whichever side is behind.', truth: 'The cards have not read his notes.', plan: 'behind' },
    bea: { title: 'Pair spotter', about: 'Banker, plus a pair bet to keep it spicy.', truth: 'The spice costs over 10%.', plan: 'pairs' },
    lars: { title: 'The tide', about: 'Six hands on Player, six on Banker. In, out.', truth: 'Prettier than the others, and no better.', plan: 'tide' },
  },
};
export const specialOf = (g: HouseId, id: string) => SPECIALS[g][id];

const seedOf = (id: string) => [...id].reduce((a, c) => (a * 31 + c.charCodeAt(0)) % 9973, 7);

/** Put down a regular's bets. An angry player bets bigger, a worried one smaller. */
export function placeFor(g: HouseState, id: number, tone: Tone, rng: Rng) {
  const s = g.seats[id]!;
  if (s.out) return;
  const sp = specialOf(g.game, s.avatar);
  const heat = 1 + Math.max(-0.4, tone.push * 18);
  const chip = (k = 1) => Math.max(g.min, Math.round((g.min * (1 + (seedOf(s.avatar) % 3)) * heat * k) / 5) * 5);
  const on = (spot: string, x = chip()) => bet(g, id, spot, Math.min(x, s.bank));
  const twice = Math.min(2 ** s.cold, 64);
  if (g.game === 'roulette') {
    const small = (n: number) => Math.max(1, Math.round(chip() / n));
    const last = g.history.slice(0, 18);
    const often = Array.from({ length: 37 }, (_, n) => [n, last.filter((x) => x === n).length] as const);
    switch (sp?.plan) {
      case 'birthdays': [3, 8, 14, 21, 29].forEach((n) => on(rl.inside(n), small(3))); break;
      case 'hot': often.sort((a, b) => b[1] - a[1]).slice(0, 3).forEach(([n]) => on(rl.inside(n), small(2))); break;
      case 'cold': on(last.filter((n) => rl.colourOf(n) === 'red').length > last.length / 2 ? 'black' : 'red'); on(['d1', 'd2', 'd3'].sort((a, b) => last.filter((n) => rl.cover(a).includes(n)).length - last.filter((n) => rl.cover(b).includes(n)).length)[0]!); break;
      case 'dozens': { const skip = rng.int(3); ['d1', 'd2', 'd3'].filter((_, i) => i !== skip).forEach((d) => on(d)); break; }
      case 'corners': on(rl.inside(17, 18, 20, 21), small(1)); on(rl.inside(25, 26, 28, 29), small(1)); break;
      case 'martingale': on('black', g.min * twice); break;
      case 'neighbours': rl.neighbours(g.history[0] ?? 17, g.wheel).forEach((n) => on(rl.inside(n), small(3))); break;
      case 'zero': on('n0', small(1)); break;
      default: on('red');
    }
  } else if (g.game === 'baccarat') {
    const w = g.history.filter((x) => x !== 'tie');
    switch (sp?.plan) {
      case 'tie': on('tie', Math.max(5, Math.round(chip() / 2))); break;
      case 'streak': on(w[0] ?? 'banker'); break;
      case 'chop': on(w[0] === 'banker' ? 'player' : 'banker'); break;
      case 'behind': on(w.filter((x) => x === 'banker').length > w.length / 2 ? 'player' : 'banker'); break;
      case 'player': on('player'); break;
      case 'martingale': on('banker', g.min * twice); break;
      case 'pairs': on('banker'); on(g.rules.pairs ? 'bpair' : 'tie', 5); break;
      case 'tide': on(Math.floor(g.round / 6) % 2 ? 'banker' : 'player'); break;
      default: on('banker');
    }
  } else if (g.game === 'craps') {
    const b = s.bets;
    const pt = g.point;
    const pass = () => !pt && !b.pass && on('pass');
    const odds = (k: number) => pt && b.pass && !b.odds && on('odds', b.pass * Math.min(k, craps.maxOdds(g.rules, pt)));
    const place = (p: number, x: number) => pt && !b[`p${p}`] && on(`p${p}`, x);
    switch (sp?.plan) {
      case 'odds': pass(); odds(s.avatar === 'dot' ? 9 : 1); break;
      case 'hard': pass(); for (const h of ['h6', 'h8']) if (!b[h] && rng.next() < 0.7) on(h, 5); break;
      case 'come': pass(); if (pt && !b.come && Object.keys(b).filter((k) => /^come\d/.test(k)).length < 3) on('come'); break;
      case 'sixeight': place(6, Math.ceil(chip() / 6) * 6); place(8, Math.ceil(chip() / 6) * 6); break;
      case 'dark': if (!pt && !b.dpass) on('dpass'); break;
      case 'seven': pass(); if (s.cold || tone.push > 0.03) on('any7', 5); break;
      case 'field': on('field'); break;
      case 'cross': place(5, chip()); place(6, Math.ceil(chip() / 6) * 6); place(8, Math.ceil(chip() / 6) * 6); if (pt) on('field'); break;
      case 'yo': pass(); on('yo', 5); break;
      default: pass();
    }
  } else {
    const c = bj.hilo(g.seen, g.rules.decks);
    const k = sp?.plan === 'counter' ? Math.max(1, Math.min(8, Math.floor(c.true))) : sp?.plan === 'press' && s.net > 0 ? 2 : 1;
    on('main', sp?.plan === 'press' && s.net > 0 ? Math.min(g.max, (s.last.main ?? g.min) * 2) : chip(k));
  }
}

/** A regular's play at the blackjack table. */
export function playFor(g: bj.BjState, id: number, tone: Tone, rng: Rng): bj.BjMove {
  const M = bj.moves(g);
  const h = g.hands[id]![g.turn.hand]!;
  const { total, soft } = bj.count(h.cards);
  const can = (m: bj.BjMove) => M.includes(m);
  const book = () => bj.lines(g)[0]!.move;
  if (rng.next() < tone.noise * 1.5) return total < 17 ? 'hit' : 'stand';
  switch (specialOf('blackjack', g.seats[id]!.avatar)?.plan) {
    case 'splitter': return can('split') ? 'split' : book();
    case 'doubler': return can('double') && !soft && total >= 8 && total <= 11 ? 'double' : book();
    case 'mimic': return total < 17 || (total === 17 && soft && g.rules.h17) ? 'hit' : 'stand';
    case 'gut': return total < 13 + rng.int(5) ? 'hit' : 'stand';
    case 'neverbust': return total >= 12 && !soft ? 'stand' : book();
    default: return book();
  }
}
export const insuresFor = (g: bj.BjState, id: number) => {
  const plan = specialOf('blackjack', g.seats[id]!.avatar)?.plan;
  return plan === 'insurance' || (plan === 'counter' && bj.insuranceEv(g) > 0);
};
export { bac };
