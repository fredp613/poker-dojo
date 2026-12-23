import type { App } from '../app/app';
import { characterOf } from '../app/minds';
import { opponentById } from '../app/opponents';
import { type Character, METER_INFO, METERS, type Mind, type Mood, moodOf, personaById, readHouseTone, readTone, type Remark, remark, standing, toneOf, type Traits } from '../core/mind';
import type { Cue } from '../core/talk';
import { face, h, sheet, toast } from './dom';

export const MOOD_INFO: Record<Mood, { mark: string; name: string; says: string }> = {
  calm: { mark: '😌', name: 'Calm', says: 'Relaxed and even.' },
  focused: { mark: '🧐', name: 'Focused', says: 'Watching everything.' },
  happy: { mark: '😄', name: 'Happy', says: 'Having a great night.' },
  talkative: { mark: '😜', name: 'Talkative', says: 'Will not stop chatting.' },
  sad: { mark: '😢', name: 'Sad', says: 'Feeling sorry for themselves.' },
  angry: { mark: '😡', name: 'Angry', says: 'On tilt and looking for a fight.' },
  nervous: { mark: '😰', name: 'Nervous', says: 'Jumpy and second-guessing.' },
  frustrated: { mark: '😤', name: 'Frustrated', says: 'Nothing is going their way.' },
  fidgety: { mark: '🫨', name: 'Fidgety', says: 'Cannot sit still. Wants to play a hand.' },
  tired: { mark: '🥱', name: 'Tired', says: 'Fading. Mistakes are coming.' },
  strange: { mark: '🤪', name: 'Strange', says: 'On their own planet.' },
};
export const moodMark = (m: Mood) => h('span', { class: 'mood', role: 'img', 'aria-label': MOOD_INFO[m].name.toLowerCase() }, MOOD_INFO[m].mark);

const TRAITS: [keyof Traits, string, string][] = [['n', 'Unshakeable', 'Touchy'], ['e', 'Quiet', 'Loud'], ['a', 'Cut-throat', 'Kind'], ['c', 'Impulsive', 'Disciplined'], ['o', 'Predictable', 'Unpredictable']];

/** Experience, rank and record. */
export function record(c: Character) {
  const s = standing(c.xp);
  return h('div', { class: 'standing' },
    h('div', { class: 'standing-row' }, h('strong', { 'data-testid': 'rank' }, s.name), h('small', null, s.next ? `${Math.ceil(s.toGo)} experience to ${s.next}` : 'Top rank')),
    h('div', { class: 'load-bar xp' }, h('i', { style: { width: `${Math.round(s.share * 100)}%` } })),
    h('small', null, `${c.games} ${c.games === 1 ? 'game' : 'games'}, ${c.wins} won, ${c.hands} ${c.hands === 1 ? 'hand' : 'hands'}${c.bestPot >= 1 ? `, best pot ${Math.round(c.bestPot)} big blinds` : ''}`));
}

/** Yours to set: drag a meter and it stays part of the game from there. */
function sliders(m: Mind, change: () => void) {
  return h('div', { class: 'meters' }, METERS.map((k) => {
    const i = METER_INFO[k];
    const input = h('input', { type: 'range', min: '0', max: '100', value: String(Math.round(m.meters[k])), 'aria-label': i.name, 'data-testid': `meter-${k}` }) as HTMLInputElement;
    input.addEventListener('input', () => {
      m.meters[k] = Number(input.value);
      change();
    });
    return h('div', { class: 'meter' }, h('div', { class: 'meter-top' }, h('strong', null, i.name)), input, h('div', { class: 'meter-ends' }, h('small', null, i.low), h('small', null, i.high)));
  }));
}
function gauges(m: Mind) {
  return h('div', { class: 'meters' }, METERS.map((k) => {
    const i = METER_INFO[k];
    const v = Math.round(m.meters[k]);
    return h('div', { class: 'meter' }, h('div', { class: 'meter-top' }, h('strong', null, i.name), h('span', { class: 'num' }, String(v))),
      h('div', { class: `gauge ${v < 30 ? 'low' : v > 70 ? 'high' : ''}`, role: 'meter', 'aria-label': i.name, 'aria-valuemin': 0, 'aria-valuemax': 100, 'aria-valuenow': v }, h('i', { style: { width: `${v}%` } })),
      h('div', { class: 'meter-ends' }, h('small', null, i.low), h('small', null, i.high)));
  }));
}

export interface PlayerSheetHooks {
  /** Something you said, and how it went down. */
  said(seat: number, cue: Cue): void;
  changed(): void;
  /** What this player is known for at a casino table. */
  extra?: HTMLElement;
}
/** The little the card needs to know about a table. */
export interface AnyTable {
  g: { seats: { name: string; avatar: string; out: boolean }[]; hero: number; handNo: number };
  spoken?: Record<number, number>;
}

export function playerSheet(app: App, s: AnyTable, seat: number, minds: Mind[], hooks: PlayerSheetHooks) {
  const p = s.g.seats[seat]!;
  const me = seat === s.g.hero;
  const m = minds[seat]!;
  const c = characterOf(app, p.avatar);
  const o = opponentById(p.avatar);
  const persona = personaById(app.settings.persona);
  const now = h('div', { class: 'now' });
  const body = h('div', { class: 'player-sheet', 'data-testid': 'player-sheet' });
  const paintNow = () => {
    const i = MOOD_INFO[m.mood];
    const effect = me ? null : (hooks.extra ? readHouseTone : readTone)(toneOf(m));
    now.replaceChildren(h('p', { class: 'mood-line' }, h('span', { class: 'mood big', 'aria-hidden': 'true' }, i.mark), h('strong', { 'data-testid': 'mood' }, i.name)), h('p', null, me ? moodForYou(m.mood) : effect ?? `${i.says} Playing their usual game.`));
  };
  const paint = () => {
    paintNow();
    const told = (s.spoken ??= {})[seat] === s.g.handNo;
    const say = (label: string, r: Remark, id: string) => h('button', { class: 'btn', disabled: told, 'data-testid': id, onclick: () => {
      (s.spoken ??= {})[seat] = s.g.handNo;
      const landed = remark(m, c, r, minds[s.g.hero]!);
      hooks.changed();
      hooks.said(seat, r === 'praise' ? 'praised' : r === 'stare' ? 'stared' : landed ? 'needled' : 'brushed');
      toast(r === 'praise' ? `${p.name} liked that` : landed ? `That got to ${p.name}` : `${p.name} shrugged it off, and enjoyed it`);
      paint();
    } }, label);
    body.replaceChildren(h('div', { class: 'player-parts' },
      h('div', { class: 'person' }, face(p.avatar, '', 'face big'), h('div', null, h('strong', null, me ? p.name : `${p.name}. ${o?.tag ?? ''}`), h('p', { class: 'quote' }, me ? `${persona.name}. ${persona.blurb}` : (o?.bio ?? '')))),
      record(c), now, hooks.extra ?? null,
      me ? [h('p', { class: 'fine' }, 'These follow the game by themselves. Move one to act a part: a calm, confident front unsettles the others, and looking rattled encourages them.'), sliders(m, () => {
        m.mood = moodOf(m, c.traits);
        paintNow();
        hooks.changed();
      })] : gauges(m),
      me || p.out ? null : h('section', null, h('h3', null, 'Say something'), h('div', { class: 'remarks' }, say('Needle', 'needle', 'needle'), say('Compliment', 'praise', 'praise'), say('Stare down', 'stare', 'stare')), h('p', { class: 'fine' }, told ? `You have had your say with ${p.name} this hand.` : 'Once per hand. Needling works better when you are confident, and can backfire on steady players.')),
      h('section', null, h('h3', null, 'Personality'), h('div', { class: 'traits' }, TRAITS.map(([k, lo, hi]) => h('div', { class: 'trait' }, h('small', null, lo), h('span', { class: 'trait-line', role: 'img', 'aria-label': `${lo} to ${hi}: ${Math.round((c.traits[k] + 1) * 50)} of 100` }, h('i', { style: { left: `${(c.traits[k] + 1) * 50}%` } })), h('small', null, hi)))))));
  };
  paint();
  sheet(me ? 'You' : p.name, body);
}

const moodForYou = (m: Mood) => ({
  calm: 'You look relaxed.', focused: 'You look locked in. They notice.', happy: 'You look like you are winning.', talkative: 'You are the life of the table.', sad: 'You look beaten. They smell it.', angry: 'You look ready to snap.',
  nervous: 'Your hands are giving you away.', frustrated: 'You look fed up.', fidgety: 'You cannot sit still.', tired: 'You look worn out.', strange: 'Nobody can work you out.',
})[m];
