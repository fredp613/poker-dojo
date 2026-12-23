/**
 * Elo for poker. Chess compares two players and one result, so we generalise it:
 *  - Tournament: finishing above an opponent counts as beating them, once per opponent.
 *  - Cash: a session is one match against the table's average rating. The result is how far
 *    the player's winnings sit from zero, measured against normal variance for that many hands.
 */
export const START_RATING = 1000;

export const expectedScore = (me: number, foe: number) => 1 / (1 + 10 ** ((foe - me) / 400));

const kFactor = (games: number, rating: number) => (games < 15 ? 48 : rating < 1800 ? 32 : 20);

export interface RatingChange {
  before: number;
  after: number;
  delta: number;
}

/**
 * @param assist 0–1, how much help was used. Gains shrink with it; losses do not.
 */
function apply(rating: number, games: number, scoreDiff: number, assist: number): RatingChange {
  let delta = kFactor(games, rating) * scoreDiff;
  if (delta > 0) delta *= 1 - 0.75 * Math.min(1, Math.max(0, assist));
  const after = Math.max(100, Math.round(rating + delta));
  return { before: rating, after, delta: after - rating };
}

export function rateTournament(rating: number, games: number, myPlace: number, foes: { rating: number; place: number }[], assist = 0): RatingChange {
  if (!foes.length) return { before: rating, after: rating, delta: 0 };
  const diff = foes.reduce((t, f) => t + (myPlace < f.place ? 1 : myPlace === f.place ? 0.5 : 0) - expectedScore(rating, f.rating), 0);
  // Scale so a full table moves the rating more than heads-up, but not five times more.
  return apply(rating, games, diff / Math.sqrt(foes.length), assist);
}

export function rateCash(rating: number, games: number, netBb: number, hands: number, foes: number[], assist = 0): RatingChange {
  if (!foes.length || hands === 0) return { before: rating, after: rating, delta: 0 };
  const sd = 9 * Math.sqrt(hands);
  const score = 0.5 + 0.5 * Math.tanh(netBb / sd);
  const avg = foes.reduce((a, b) => a + b, 0) / foes.length;
  const size = Math.min(1, hands / 40);
  return apply(rating, games, (score - expectedScore(rating, avg)) * size, assist);
}

/** One 0–100 score per game: how well it was played first, how it turned out second. */
export function gameScore(accuracy: number, result: number): number {
  return Math.round(0.75 * accuracy + 25 * Math.min(1, Math.max(0, result)));
}

/**
 * House games. Results are mostly luck and the odds always favour the house, so the rating follows
 * how well you decided and answered, against what the level expects.
 */
export function rateHouse(rating: number, games: number, level: number, accuracy: number, decisions: number, assist = 0): RatingChange {
  if (!decisions) return { before: rating, after: rating, delta: 0 };
  const score = Math.min(1, Math.max(0, (accuracy - 55) / 40));
  return apply(rating, games, 1.4 * (score - expectedScore(rating, level)) * Math.min(1, decisions / 20), assist);
}
