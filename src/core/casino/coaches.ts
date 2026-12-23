import type { HouseId } from './types';

export interface HouseCoach {
  id: string;
  game: HouseId;
  name: string;
  rank: number;
  /** Best rating in this game needed to unlock. */
  unlock: number;
  focus: string;
  bio: string;
  /** How much a hint tells you: the pick, the prices, or every number. */
  shows: 1 | 2 | 3;
  voice: { open: string[]; good: string[]; bad: string[] };
}

export const HOUSE_COACHES: HouseCoach[] = [
  { id: 'hal', game: 'blackjack', name: 'Hal Winslow', rank: 1, unlock: 0, focus: 'When to stand, when to hit', bio: 'Dealt on river boats for thirty years. Still squares every deck he touches.', shows: 1, voice: { open: ['Look at my card first, then yours.', 'Easy now. Think of the dealer’s ten.'], good: ['By the book.', 'That’s the play.'], bad: ['The book disagrees.', 'I’ve seen that cost a boat.'] } },
  { id: 'odile', game: 'blackjack', name: 'Odile Marchand', rank: 2, unlock: 1080, focus: 'Doubles, splits and soft hands', bio: 'Pastry judge. Says a soft 18 is like a soufflé: brave people ruin it, timid people waste it.', shows: 2, voice: { open: ['Now it becomes interesting.', 'Soft hands forgive. Use that.'], good: ['Delicious.', 'Perfect timing.'], bad: ['Too timid.', 'Flat. Again.'] } },
  { id: 'desmond', game: 'blackjack', name: 'Desmond Achterberg', rank: 3, unlock: 1350, focus: 'What each choice is worth', bio: 'Actuary. Brings his own pencil, and sharpens it at you.', shows: 3, voice: { open: ['To two decimals, please.', 'Let us price this.'], good: ['Within tolerance.', 'Correct to the cent.'], bad: ['That has a cost. I wrote it down.', 'An avoidable expense.'] } },
  { id: 'lin', game: 'blackjack', name: 'Lin Okonjo', rank: 4, unlock: 1650, focus: 'Counting and changing plays', bio: 'Barred from eleven casinos and one bingo hall. Remembers every card you have ever shown her.', shows: 3, voice: { open: ['What’s the count? Don’t look at me.', 'The shoe is talking.'], good: ['You felt that shift.', 'Good count, good play.'], bad: ['The count said otherwise.', 'You lost the thread.'] } },

  { id: 'fleur', game: 'roulette', name: 'Fleur Bellamy', rank: 1, unlock: 0, focus: 'The layout and the payouts', bio: 'Croupier turned dance teacher. Counts chips in waltz time.', shows: 1, voice: { open: ['One, two, three, place your bets.', 'Let the ball lead.'], good: ['Graceful.', 'Lovely footwork.'], bad: ['You stepped on my toes.', 'Out of time.'] } },
  { id: 'gil', game: 'roulette', name: 'Gil Navarro', rank: 2, unlock: 1080, focus: 'Why systems fail', bio: 'Lost a taxi to the doubling system. Got it back by driving it.', shows: 2, voice: { open: ['I tried that one in ’98.', 'The wheel has no memory. I do.'], good: ['Sensible. Boring. Good.', 'My taxi and I approve.'], bad: ['That’s how the taxi went.', 'Ask me about ’98.'] } },
  { id: 'irina', game: 'roulette', name: 'Irina Sokol', rank: 3, unlock: 1350, focus: 'The wheel, pocket by pocket', bio: 'Watchmaker. Can hear a ball bearing think.', shows: 3, voice: { open: ['Listen to the order of the pockets.', 'The wheel is a map. Read it.'], good: ['Precise.', 'Every gear in place.'], bad: ['A tooth out of line.', 'Look at the wheel, not the cloth.'] } },
  { id: 'ambrose', game: 'roulette', name: 'Ambrose Teller', rank: 4, unlock: 1650, focus: 'Payouts at a glance', bio: 'Ran the exam room for croupiers. Nobody has ever seen him use a calculator.', shows: 3, voice: { open: ['Your answer, before the ball lands.', 'Numbers, please.'], good: ['Pass.', 'Full marks.'], bad: ['Fail. Sit it again.', 'See me afterwards.'] } },

  { id: 'tuck', game: 'craps', name: 'Tuck Malone', rank: 1, unlock: 0, focus: 'The pass line and the point', bio: 'Ex-bouncer. Blows on everyone’s dice whether they like it or not.', shows: 1, voice: { open: ['Line first, everything else later!', 'What’s the point? No, really, what is it?'], good: ['That’s how you do it!', 'Solid, kid.'], bad: ['Easy, tiger.', 'That’s a sucker bet, pal.'] } },
  { id: 'bibi', game: 'craps', name: 'Bibi Castellanos', rank: 2, unlock: 1080, focus: 'Free odds and place bets', bio: 'Runs a food truck. Never met a free side she would not take.', shows: 2, voice: { open: ['Take the free thing. Always.', 'What’s cheap today?'], good: ['Now you’re shopping.', 'Extra sauce, no charge.'], bad: ['You paid full price for that?', 'Tourist menu.'] } },
  { id: 'noah', game: 'craps', name: 'Noah Lindgren', rank: 3, unlock: 1350, focus: 'Every price on the table', bio: 'Physics teacher. Thirty-six ways, he says, and then draws them all.', shows: 3, voice: { open: ['Thirty-six ways. Count them.', 'Draw the grid in your head.'], good: ['Correct working, too.', 'Gold star.'], bad: ['Show your working.', 'Count the ways again.'] } },
  { id: 'queenie', game: 'craps', name: 'Queenie Drax', rank: 4, unlock: 1650, focus: 'Both sides of the dice', bio: 'Bets against the shooter and sends them flowers afterwards.', shows: 3, voice: { open: ['Which side are you on, darling?', 'Somebody has to root for the seven.'], good: ['Cold and correct.', 'I’d have done the same.'], bad: ['Sentimental.', 'You let the crowd bet for you.'] } },

  { id: 'pearl', game: 'baccarat', name: 'Pearl Ng', rank: 1, unlock: 0, focus: 'Counting to nine', bio: 'Primary-school teacher. Gives stickers. They are worth having.', shows: 1, voice: { open: ['Just the last digit, remember.', 'Tens are zero. Say it with me.'], good: ['Sticker for you.', 'Very neat.'], bad: ['Let’s try that again.', 'Hmm. Count with me.'] } },
  { id: 'bruno', game: 'baccarat', name: 'Bruno Castelli', rank: 2, unlock: 1080, focus: 'Commission and side bets', bio: 'Tailor. Believes a side bet is a jacket with three sleeves.', shows: 2, voice: { open: ['Keep the lines clean.', 'Nothing extra. Nothing.'], good: ['It fits.', 'Elegant.'], bad: ['Too much fabric.', 'Three sleeves.'] } },
  { id: 'sylvie', game: 'baccarat', name: 'Sylvie Ashgrove', rank: 3, unlock: 1350, focus: 'The third-card rules', bio: 'Stage magician. Knows which card comes next, and will not say how. It’s the rules.', shows: 3, voice: { open: ['No trick. Just the rule.', 'Watch the third card.'], good: ['And there it is.', 'Applause.'], bad: ['You looked at the wrong hand.', 'Misdirected.'] } },
  { id: 'maxim', game: 'baccarat', name: 'Maxim Duval', rank: 4, unlock: 1650, focus: 'Dealing the big table', bio: 'Forty years in white gloves. Has never dropped a card or raised an eyebrow.', shows: 3, voice: { open: ['Messieurs, mesdames.', 'Your call, croupier.'], good: ['Impeccable.', 'As it should be.'], bad: ['We do not do that here.', 'An eyebrow was nearly raised.'] } },
];
export const coachesFor = (g: HouseId) => HOUSE_COACHES.filter((c) => c.game === g);
export const houseCoach = (g: HouseId, id: string | null) => HOUSE_COACHES.find((c) => c.game === g && c.id === id) ?? coachesFor(g)[0]!;

/** The people running the tables. */
export const DEALERS: Record<HouseId, { id: string; name: string }> = {
  blackjack: { id: 'ada', name: 'Ada' }, roulette: { id: 'milo', name: 'Milo' }, craps: { id: 'rosa', name: 'Rosa' }, baccarat: { id: 'quincy', name: 'Quincy' },
};
