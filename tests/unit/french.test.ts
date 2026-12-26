import { describe, expect, it } from 'vitest';
import { strings } from '../../scripts/strings';
import { FR } from '../../src/i18n/fr';
import { translator } from '../../src/i18n/translate';

const fr = (s: string, ...names: string[]) => translator(FR, new Set(names))(s);

describe('French', () => {
  it('builds sentences from their parts', () => {
    expect(fr('Play the king of spades.')).toBe('Jouez le roi de pique.');
    expect(fr('Walt wins with 31 cards.', 'Walt')).toBe('Walt gagne avec 31 cartes.');
    expect(fr('Full house, aces over kings')).toBe('Full aux as par les rois');
    expect(fr('You win the bid. Put 3 cards aside.')).toBe('Vous remportez l’annonce. Mettez 3 cartes de côté.');
  });
  it('reads out long lists of cards', () => {
    const t = translator(FR, new Set());
    const cards = ['six of diamonds', 'deuce of clubs', 'king of hearts', 'ace of spades', 'ten of hearts', 'jack of clubs', 'three of spades'];
    for (let n = 1; n <= 7; n++) t(`Your cards: ${cards.slice(0, n).join(', ')}. Board: none.`);
    expect([...t.missed]).toEqual([]);
    expect(t('Your cards: six of diamonds, ace of spades. Board: none.')).toBe('Vos cartes\u00a0: six de carreau, as de pique. Tableau\u00a0: aucune.');
  });
  it('leaves names alone, even names that are words', () => {
    expect(fr('War wins.', 'War')).toBe('War gagne.');
    expect(fr('War')).toBe('Bataille');
  });
  it('writes numbers and money the Quebec way', () => {
    expect(fr('You win $1,250.50.')).toBe('Vous gagnez 1\u00a0250,50\u00a0$.');
    expect(fr('Call $5')).toBe('Suivre 5\u00a0$');
    expect(fr('75% win')).toBe('75\u00a0% gagnant');
  });
  it('keeps every value in every sentence', () => {
    const slots = (s: string) => (s.match(/\{\d\}/g) ?? []).sort().join();
    for (const [en, to] of Object.entries(FR.words)) expect(slots(to), en).toBe(slots(en));
  });
  it('covers every sentence in the code', () => {
    const tr = translator(FR, new Set());
    for (const s of strings().keys()) tr(s);
    const left = [...tr.missed].map((m) => m.split('  <  ')).filter(([part, whole]) => /\s/.test(whole!) && !KNOWN.test(whole!) && /[a-z]{2}/i.test(part!.replace(/\{\d\}/g, '')));
    expect(left.map((x) => x.join('  <  '))).toEqual([]);
  });
});
/** Joined from pieces while playing (the browser test covers those), names, internal messages and code that look like sentences to the script. */
const KNOWN = /^(\{0\} win(\{1\})?$|\{0\}Your turn\. \{1\}$|\s*or the \{0\}$|\{0\} drew\{1\}|\{0\} the \{1\}\.\{2\}|PRAGMA|SELECT|btn |face |note |big (blue|red)$|[A-Z]\p{L}+ [A-Z]\p{L}+$)/u;
