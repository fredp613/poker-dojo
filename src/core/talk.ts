import type { Mood, Traits } from './mind';
import type { Rng } from './rng';

/** Table talk. Cheeky, never cruel, and never about anything but the poker. */
export type Cue = 'win' | 'bigwin' | 'lose' | 'badbeat' | 'raise' | 'allin' | 'fold' | 'idle' | 'needled' | 'brushed' | 'praised' | 'stared' | 'heroLost' | 'heroWon';

const ANY: Record<Exclude<Cue, 'idle'>, string[]> = {
  win: ['Thank you, thank you. I’m here all night.', 'That one paid for parking.', 'Come to me, little chips.', 'And that is why I wore the lucky socks.', 'I’ll take it.', 'You love to see it. Well, I do.'],
  bigwin: ['Somebody call a bigger table.', 'I’m going to need a second chair for these chips.', 'Did everyone get a good look at that?', 'Stack them high, dealer.', 'That’s going in the memoirs.'],
  lose: ['Enjoy it. They’re only visiting.', 'I was being generous.', 'Lovely. Just lovely.', 'I’ve lost bigger pots to worse people.', 'Keep them warm for me.', 'Fine. I didn’t like those chips.'],
  badbeat: ['On the last card? Really?', 'One card. ONE card.', 'I want to speak to the deck’s manager.', 'I had that won until I didn’t.', 'The river and I are no longer friends.'],
  raise: ['Let’s make this interesting.', 'Price just went up.', 'Tourists out, please.', 'I’d fold, if I were you.', 'Don’t look at me. Look at the bet.', 'Cute bet. Here’s a real one.'],
  allin: ['All of it. Your problem now.', 'Go on, call. I dare you.', 'Shove o’clock.', 'I packed light anyway.'],
  fold: ['Take it. I’ll have the next one.', 'I’m saving my energy for you.', 'Too rich for this hand.', 'Pass. I can smell a trap.'],
  needled: ['Oh, we’re doing that now?', 'Say it again with a bigger bet.', 'That’s it. You’re on my list.', 'Rude. Accurate, but rude.', 'I’m not upset. You’re upset.'],
  brushed: ['Is that your best line?', 'I’ve heard worse from the vending machine.', 'Aw. Somebody’s nervous.', 'Keep talking. I’m reading you.'],
  praised: ['Well, now I feel bad for what comes next.', 'You’re all right, you know that?', 'Flattery works. Carry on.', 'Stop it. Don’t stop it.'],
  stared: ['Is there something on my face?', 'You blinked.', 'My eyes are up here. My chips are down there.', 'I practise this in the mirror.'],
  heroLost: ['Tough one. For you.', 'Would you like a tissue or a rebuy?', 'We’ve all been there. You more than most.', 'I felt that from over here.'],
  heroWon: ['Beginner’s luck has a time limit.', 'Don’t get used to it.', 'Who let this one in?', 'Even a stopped clock, my friend.'],
};
const IDLE: Record<Mood, string[]> = {
  calm: ['Nice night for it.', 'No rush. I’ve got all evening.'],
  focused: ['Shh. I’m counting.', 'I know what you had last hand.'],
  happy: ['I love this game!', 'Best seat in the house.', 'Is it me or is this deck friendly tonight?'],
  talkative: ['Did I tell you about the time I folded a full house?', 'So my cousin says never play cards with a man called Lars.', 'Anybody hungry? I’m hungry. Let’s talk about sandwiches.', 'I once won a boat. Long story. Small boat.'],
  sad: ['Deal me something kind for once.', 'My chips used to have friends.', 'It’s fine. I’m fine.'],
  angry: ['Next one who raises me is getting it back double.', 'Who shuffled this? Show your hands.', 'I’m not leaving until I’m even.'],
  nervous: ['Is it warm in here?', 'I should have stayed home.', 'Don’t look at my hands.'],
  frustrated: ['Seven-two again. Naturally.', 'Can I get a new deck? Or new hands?', 'I’ve seen better cards in a birthday aisle.'],
  fidgety: ['Come on, come on, come on.', 'Are we playing or posing for a painting?', 'Tick tock.'],
  tired: ['Wake me when I’m in the blind.', 'One more hour. I said that three hours ago.', '*yawns*'],
  strange: ['The jack of spades winked at me.', 'Do chips dream?', 'I only play hands that rhyme.', 'My left elbow says you’re bluffing.'],
};

/** How likely someone is to speak up, 0–1. */
export function chatty(t: Traits, mood: Mood, cue: Cue): number {
  const base = cue === 'idle' ? 0.05 : cue === 'fold' ? 0.05 : cue === 'raise' ? 0.14 : cue === 'heroLost' || cue === 'heroWon' ? 0.16 : cue === 'win' || cue === 'lose' ? 0.32 : 0.7;
  const m = mood === 'talkative' ? 1.8 : mood === 'happy' || mood === 'angry' || mood === 'strange' ? 1.3 : mood === 'focused' || mood === 'tired' ? 0.5 : 1;
  return Math.min(0.95, base * m * (1 + 0.6 * t.e));
}

/** Pick a line, avoiding ones heard lately. `recent` is kept by the caller. */
export function line(cue: Cue, mood: Mood, rng: Rng, recent: string[] = []): string {
  const pool = cue === 'idle' ? IDLE[mood] : ANY[cue];
  const fresh = pool.filter((x) => !recent.includes(x));
  const from = fresh.length ? fresh : pool;
  return from[rng.int(from.length)]!;
}
