import { h } from './dom';

/** A labelled loading bar. */
export function progressBar(label: string) {
  const fill = h('i');
  const text = h('span', null, label);
  const bar = h('div', { class: 'load-bar', role: 'progressbar', 'aria-label': 'Loading', 'aria-valuemin': 0, 'aria-valuemax': 100, 'aria-valuenow': 0 }, fill);
  const el = h('div', { class: 'loading', 'data-testid': 'loading' }, text, bar);
  return {
    el,
    set(share: number, what?: string) {
      const p = Math.round(Math.max(0, Math.min(1, share)) * 100);
      fill.style.width = `${p}%`;
      bar.setAttribute('aria-valuenow', String(p));
      if (what) text.textContent = what;
    },
  };
}
