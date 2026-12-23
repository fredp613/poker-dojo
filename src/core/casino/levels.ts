import type { BacRules } from './baccarat';
import type { BjRules } from './blackjack';
import type { CrapsRules } from './craps';
import type { Wheel } from './roulette';
import type { HouseId } from './types';

interface Base {
  level: number;
  name: string;
  /** Anchor for the player's rating, as with poker opponents. */
  rating: number;
  blurb: string;
  min: number;
  max: number;
}
export type BjLevel = Base & { rules: BjRules };
export type RouletteLevel = Base & { rules: { wheel: Wheel; calls: boolean } };
export type CrapsLevel = Base & { rules: CrapsRules };
export type BacLevel = Base & { rules: BacRules };

const R = [800, 1100, 1400, 1700, 2000];
export const LEVELS: { blackjack: BjLevel[]; roulette: RouletteLevel[]; craps: CrapsLevel[]; baccarat: BacLevel[] } = {
  blackjack: [
    { level: 1, name: 'Kitchen table', rating: R[0]!, blurb: 'Two decks, dealer stands on soft 17. Learn the basic plays.', min: 5, max: 200, rules: { decks: 2, h17: false, das: true, natural: 1.5, surrender: false, deep: 0.6 } },
    { level: 2, name: 'Main floor', rating: R[1]!, blurb: 'Six decks and soft hands. Questions on totals and payouts.', min: 10, max: 500, rules: { decks: 6, h17: false, das: true, natural: 1.5, surrender: false, deep: 0.7 } },
    { level: 3, name: 'Strip rules', rating: R[2]!, blurb: 'Dealer draws on soft 17, and you may surrender.', min: 15, max: 750, rules: { decks: 6, h17: true, das: true, natural: 1.5, surrender: true, deep: 0.75 } },
    { level: 4, name: 'Counter’s corner', rating: R[3]!, blurb: 'Two decks dealt deep. Keep the running count.', min: 25, max: 1000, rules: { decks: 2, h17: true, das: true, natural: 1.5, surrender: false, deep: 0.8 } },
    { level: 5, name: 'Back-room shoe', rating: R[4]!, blurb: 'Eight decks. True counts and plays that change with them.', min: 25, max: 2500, rules: { decks: 8, h17: true, das: true, natural: 1.5, surrender: true, deep: 0.85 } },
  ],
  roulette: [
    { level: 1, name: 'First spin', rating: R[0]!, blurb: 'French wheel: half your even-money bet back on zero.', min: 5, max: 500, rules: { wheel: 'french', calls: false } },
    { level: 2, name: 'European floor', rating: R[1]!, blurb: 'One zero. Learn what every bet pays.', min: 5, max: 500, rules: { wheel: 'european', calls: false } },
    { level: 3, name: 'Racetrack', rating: R[2]!, blurb: 'Announced bets and neighbours. Know the wheel.', min: 5, max: 1000, rules: { wheel: 'european', calls: true } },
    { level: 4, name: 'Double zero', rating: R[3]!, blurb: 'American wheel, with one bet that is worse than the rest.', min: 10, max: 1000, rules: { wheel: 'american', calls: false } },
    { level: 5, name: 'Croupier’s exam', rating: R[4]!, blurb: 'Three zeros, and payouts across several bets at once.', min: 10, max: 2000, rules: { wheel: 'triple', calls: false } },
  ],
  craps: [
    { level: 1, name: 'Street corner', rating: R[0]!, blurb: 'Single odds. Learn the line and the point.', min: 5, max: 200, rules: { odds: 1, field12: 3 } },
    { level: 2, name: 'Friday crew', rating: R[1]!, blurb: 'Double odds and place bets.', min: 5, max: 500, rules: { odds: 2, field12: 3 } },
    { level: 3, name: 'Pit table', rating: R[2]!, blurb: '3-4-5 times odds. Know the true prices.', min: 10, max: 1000, rules: { odds: 345, field12: 3 } },
    { level: 4, name: 'Boxman’s eye', rating: R[3]!, blurb: 'A field that pays less, and harder questions.', min: 15, max: 1000, rules: { odds: 345, field12: 2 } },
    { level: 5, name: 'High limit', rating: R[4]!, blurb: 'Ten times odds. Every price, from memory.', min: 25, max: 5000, rules: { odds: 10, field12: 2 } },
  ],
  baccarat: [
    { level: 1, name: 'Mini table', rating: R[0]!, blurb: 'Player, Banker or Tie. Learn to count to nine.', min: 5, max: 500, rules: { decks: 8, banker: 'five', tie: 8, pairs: false } },
    { level: 2, name: 'Midi room', rating: R[1]!, blurb: 'Pair bets open. Work out the commission.', min: 10, max: 1000, rules: { decks: 8, banker: 'five', tie: 8, pairs: true } },
    { level: 3, name: 'No commission', rating: R[2]!, blurb: 'Banker pays even money, except when it wins with 6.', min: 15, max: 1500, rules: { decks: 8, banker: 'six', tie: 8, pairs: true } },
    { level: 4, name: 'Riviera', rating: R[3]!, blurb: 'Six decks, Tie pays 9. Call the third card.', min: 25, max: 2500, rules: { decks: 6, banker: 'five', tie: 9, pairs: true } },
    { level: 5, name: 'Salon privé', rating: R[4]!, blurb: 'You are the croupier: every banker draw, by heart.', min: 50, max: 10000, rules: { decks: 8, banker: 'five', tie: 8, pairs: true } },
  ],
};
export const levelOf = (g: HouseId, n: number) => LEVELS[g][n - 1] ?? LEVELS[g][0]!;

export const HOUSE_INFO: Record<HouseId, { name: string; blurb: string; verb: string; round: string; rules: string[] }> = {
  blackjack: { name: 'Blackjack', blurb: 'Get closer to 21 than the dealer. Your choices matter most here.', verb: 'Deal', round: 'hand', rules: ['Get closer to 21 than the dealer without going over. Faces count 10, aces 1 or 11.', 'An ace with a ten on the first two cards is blackjack and pays extra.', 'The dealer draws to 16 and stands on 17. On some tables they draw on soft 17.', 'Double: one more card for twice the bet. Split: turn a pair into two hands.'] },
  roulette: { name: 'Roulette', blurb: 'Red, black or your lucky number. Learn the layout and the prices.', verb: 'Spin', round: 'spin', rules: ['Bet on where the ball lands. One number pays 35 to 1.', 'Cover more numbers and it pays less: a split 17 to 1, a corner 8, a dozen 2, a colour 1.', 'The zeros are the house’s edge. Every spin is independent of the last.', 'Press a number and slide to an edge or a corner to bet on two, three, four or six at once.'] },
  craps: { name: 'Craps', blurb: 'Two dice and a loud table. Home of the only free bet in the house.', verb: 'Roll', round: 'roll', rules: ['Pass line: 7 or 11 wins on the first roll, 2, 3 or 12 loses. Anything else becomes the point.', 'Then the point must come before a 7. Don’t pass is the other side of that bet.', 'Odds go behind your line bet once there is a point, and pay the true price.', 'Place bets win when their number comes before a 7. They rest on the first roll.'] },
  baccarat: { name: 'Baccarat', blurb: 'Player or Banker, closest to nine. Simple to play, sharp to know.', verb: 'Deal', round: 'hand', rules: ['Two hands are dealt. Bet on which ends closer to nine. Tens and faces count 0, and only the last digit counts.', 'Eight or nine on two cards ends it. Otherwise fixed rules decide the third cards. Nobody chooses.', 'Banker wins slightly more often, so it pays a little less.', 'On a tie, Player and Banker bets are returned.'] },
};
