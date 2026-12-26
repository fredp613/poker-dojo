import type { App } from '../app/app';
import { createLive, DEFAULT_LIVE, type LiveSetup, MAX_SEATS, REAL_GAMES } from '../app/session';
import { DIFFICULTIES } from '../core/ai/bot';
import { VARIANTS } from '../core/variants';
import { choice, confirmSheet, h, toast, toggle } from './dom';

/** A small number box. `cash` allows cents. */
export function numberBox(label: string, value: number, change: (n: number) => void, o: { cash: boolean; id?: string; hidden?: boolean }) {
  const el = h('input', { type: 'text', inputmode: o.cash ? 'decimal' : 'numeric', value: o.cash && value % 1 ? value.toFixed(2) : String(value), 'aria-label': label, 'data-testid': o.id, maxlength: '9' }) as HTMLInputElement;
  const read = () => Number(el.value.replace(/[^\d.]/g, '')) || 0;
  el.addEventListener('focus', () => el.select());
  el.addEventListener('input', () => change(o.cash ? Math.round(read() * 100) / 100 : Math.round(read())));
  const box = h('span', { class: 'money-box' }, o.cash ? h('span', { 'aria-hidden': 'true' }, '$') : null, el);
  return o.hidden ? box : h('label', { class: 'entry' }, h('span', null, label), box);
}

export function realSetupScreen(app: App) {
  const kept = (app.profile.settings as { live?: Partial<LiveSetup> }).live;
  const s: LiveSetup = structuredClone({ ...DEFAULT_LIVE, ...kept });
  if (!REAL_GAMES.includes(s.variant)) s.variant = 'nlhe';
  const root = h('main', { class: 'page lobby real-setup' });

  const begin = async () => {
    const what = s.mode === 'cash' ? 'money' : 'chips';
    if (!(s.bb > 0) || s.sb > s.bb) return toast('The big blind must be more than zero and at least as big as the small blind');
    const broke = s.players.findIndex((p) => !(p.stack > 0));
    if (broke >= 0) return toast(`Give ${broke === 0 ? 'yourself' : s.players[broke]!.name || `player ${broke + 1}`} some ${what}`);
    if (app.live && !(await confirmSheet('Replace your real table?', 'You have one in progress. Starting a new one drops it without a result.', 'Start new table'))) return;
    void app.patch({ settings: { ...app.profile.settings, live: s } });
    app.live = createLive(s, app.me.username);
    app.go('real/table');
  };

  const draw = () => {
    const v = VARIANTS[s.variant];
    const cash = s.mode === 'cash';
    const all = h('div', { class: 'seats' }, s.players.map((p, i) => h('div', { class: 'seat-row', 'data-testid': `row-${i}` },
      h('label', { class: 'dealer-pick' }, h('input', { type: 'radio', name: 'dealer', checked: s.button === i, 'aria-label': `${i === 0 ? 'You have' : `Player ${i + 1} has`} the dealer button`, onchange: () => {
        s.button = i;
      } }), h('span', { 'aria-hidden': 'true' }, 'D')),
      h('input', { type: 'text', class: 'name-box', value: p.name, placeholder: i === 0 ? `You (${app.me.username})` : `Player ${i + 1}`, 'aria-label': i === 0 ? 'Your name' : `Name of player ${i + 1}`, maxlength: '14', autocomplete: 'off', 'data-testid': `name-${i}`, oninput: (e: Event) => {
        p.name = (e.target as HTMLInputElement).value;
      } }),
      numberBox(i === 0 ? 'Your chips' : `Chips for player ${i + 1}`, p.stack, (n) => {
        p.stack = n;
      }, { cash, id: `stack-${i}`, hidden: true }),
      i > 0 && s.players.length > 2 ? h('button', { class: 'round small', 'aria-label': `Remove player ${i + 1}`, onclick: () => {
        s.players.splice(i, 1);
        if (s.button >= i) s.button = Math.max(0, s.button - 1);
        draw();
      } }, '×') : h('span', { class: 'round small ghost' }))));
    root.replaceChildren(
      h('h1', null, 'Your real table'),
      h('p', null, 'Play with real cards and people. You enter what happens, and Poker Dojo works out the odds, the pots and what your coach would do.'),
      h('p', { class: 'fine' }, 'Made for friendly games. Tell the others you are using a coach. Card rooms do not allow it, and neither do most games for money.'),
      h('section', { class: 'setup' },
        h('h2', null, 'Game'),
        h('label', { class: 'entry' }, h('span', null, 'Poker game'), h('select', { 'data-testid': 'real-game', onchange: (e: Event) => {
          s.variant = (e.target as HTMLSelectElement).value as LiveSetup['variant'];
          draw();
        } }, REAL_GAMES.map((x) => h('option', { value: x, selected: x === s.variant }, VARIANTS[x].name)))),
        choice('Play for', [{ value: 'cash' as const, label: 'Cash game' }, { value: 'tournament' as const, label: 'Tournament' }], s.mode, (m) => {
          s.mode = m;
          const [sb, bb, stack] = m === 'cash' ? [1, 2, 200] : [10, 20, 1500];
          Object.assign(s, { sb, bb, ante: 0 });
          for (const p of s.players) p.stack = stack!;
          draw();
        }),
        h('div', { class: 'fields' },
          v.id === 'short' ? null : numberBox('Small blind', s.sb, (n) => {
            s.sb = n;
          }, { cash, id: 'sb' }),
          numberBox(v.id === 'short' ? 'Button blind' : 'Big blind', s.bb, (n) => {
            s.bb = n;
          }, { cash, id: 'bb' }),
          numberBox('Ante', s.ante, (n) => {
            s.ante = n;
          }, { cash, id: 'ante' })),
        h('p', { class: 'fine' }, v.structure === 'FL' ? 'Bets are one big blind, then two on the turn and river. You can change the blinds between hands.' : 'You can change the blinds between hands.')),
      h('section', { class: 'setup' },
        h('h2', null, 'Players'),
        h('p', { class: 'fine' }, 'You first, then clockwise from your left. Names are optional. D marks who deals the first hand.'),
        all,
        h('div', { class: 'row' },
          s.players.length < MAX_SEATS ? h('button', { class: 'btn', 'data-testid': 'add-player', onclick: () => {
            s.players.push({ name: '', stack: s.players[0]!.stack });
            draw();
          } }, 'Add a player') : null,
          h('button', { class: 'btn', 'data-testid': 'same-chips', onclick: () => {
            for (const p of s.players) p.stack = s.players[0]!.stack;
            draw();
          } }, 'Give everyone what I have'))),
      h('section', { class: 'setup' },
        h('h2', null, 'Your rating'),
        toggle('Count this game', `Changes your ${cash ? 'cash' : 'tournament'} rating, like any other game.`, s.ranked, (x) => {
          s.ranked = x;
        }),
        h('fieldset', { class: 'levels' }, h('legend', null, 'How good are the others?'), DIFFICULTIES.map((d) => h('label', { class: 'level', 'data-testid': `real-level-${d.level}` },
          h('input', { type: 'radio', name: 'real-level', checked: d.level === s.level, onchange: () => {
            s.level = d.level;
          } }),
          h('span', { class: 'pips', 'aria-hidden': 'true' }, Array.from({ length: 5 }, (_, i) => h('i', { class: i < d.level ? 'on' : '' }))),
          h('span', { class: 'level-text' }, h('strong', null, SKILL[d.level - 1]!)), h('span', { class: 'num' }, String(d.rating))))),
        h('button', { class: 'btn primary deal', 'data-testid': 'begin', onclick: () => void begin() }, 'Start the table'),
        h('button', { class: 'btn', onclick: () => app.go('play') }, 'Back')));
  };
  draw();
  return root;
}

const SKILL = ['Just learning', 'Play now and then', 'Know what they are doing', 'Strong regulars', 'Better than most'];
