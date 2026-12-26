import { h } from './dom';

const N = 40;

/**
 * The evaluation bar, drawn as a dealer's chip tray seen from above: your share of the pot
 * is the gold chips. A notch marks the share you need for a call to break even.
 */
export function rack(label = 'Your share of the pot') {
  const chips = Array.from({ length: N }, () => h('i'));
  const notch = h('b', { class: 'notch', hidden: true });
  const el = h('div', { class: 'rack', role: 'meter', 'aria-label': label, 'aria-valuemin': 0, 'aria-valuemax': 100, 'aria-valuenow': 0, 'aria-valuetext': 'Not known yet' }, h('div', { class: 'rack-chips' }, chips), notch);
  return {
    el,
    set(win: number | null, tie = 0, need = 0) {
      el.classList.toggle('empty', win === null);
      const w = Math.round((win ?? 0) * N);
      const t = Math.round(((win ?? 0) + tie) * N);
      chips.forEach((c, i) => {
        c.className = i < w ? 'you' : i < t ? 'tie' : '';
      });
      const p = Math.round((win ?? 0) * 100);
      el.setAttribute('aria-valuenow', String(p));
      el.setAttribute('aria-valuetext', win === null ? 'Not known yet' : `${p}%`);
      notch.hidden = !(need > 0 && win !== null);
      notch.style.left = `${need * 100}%`;
    },
  };
}
