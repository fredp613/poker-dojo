type Child = Node | string | number | null | undefined | false | Child[];
type Props = Record<string, unknown> & { class?: string };

/** Tiny element builder. Text always goes in as text nodes, so nothing a user types can become markup. */
export function h<K extends keyof HTMLElementTagNameMap>(tag: K, props?: Props | null, ...kids: Child[]): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props ?? {})) {
    if (v === undefined || v === null || v === false) continue;
    if (k === 'class') el.className = String(v);
    else if (k === 'style' && typeof v === 'object') for (const [p, x] of Object.entries(v as object)) el.style.setProperty(p, String(x));
    else if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2).toLowerCase(), v as EventListener);
    else if (k in el && typeof v !== 'string') (el as unknown as Record<string, unknown>)[k] = v;
    else el.setAttribute(k, v === true ? '' : String(v));
  }
  add(el, kids);
  return el;
}
function add(el: Element, kids: Child[]) {
  for (const k of kids) {
    if (Array.isArray(k)) add(el, k);
    else if (k instanceof Node) el.append(k);
    else if (k !== null && k !== undefined && k !== false) el.append(String(k));
  }
}

export function svg(markup: string, cls = ''): SVGSVGElement {
  const t = document.createElement('template');
  t.innerHTML = markup.trim();
  const el = t.content.firstElementChild as SVGSVGElement;
  if (cls) el.setAttribute('class', cls);
  return el;
}

const P = (d: string) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
export const ICONS = {
  play: P('<path d="M6 3h9a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2z"/><path d="M17 7l3 1-3 11"/><path d="M10.5 8.5c-2 2.5-3 3.200-3 4.600a1.500 1.500 0 0 0 3 .4 1.500 1.500 0 0 0 3-.4c0-1.400-1-2.100-3-4.600z"/>'),
  casino: P('<rect x="3" y="9" width="12" height="12" rx="2.500"/><path d="M11 5.500l1.200-1.700a2 2 0 0 1 2.800-.5l5.300 3.800a2 2 0 0 1 .5 2.800L18 13.500"/><path d="M7 13h.01M11 17h.01M16.500 8h.01"/>'),
  family: P('<rect x="3" y="6" width="9" height="13" rx="2" transform="rotate(-10 7.500 12.500)"/><path d="M13 5.500l5.600 1.100a2 2 0 0 1 1.600 2.300l-1.700 9a2 2 0 0 1-2.300 1.600l-3.200-.6"/><path d="M7.500 10.500v4M5.500 12.500h4"/>'),
  coach: P('<path d="M4 5h16v10H9l-5 4z"/><path d="M8.500 10h7"/>'),
  stats: P('<path d="M4 20V10M10 20V4M16 20v-7M21 20H3"/>'),
  settings: P('<path d="M4 7h10M18 7h2M4 17h2M10 17h10"/><circle cx="16" cy="7" r="2"/><circle cx="8" cy="17" r="2"/>'),
  invite: P('<rect x="3" y="5" width="18" height="14" rx="2"/><path d="M3 8l9 6 9-6"/>'),
  close: P('<path d="M6 6l12 12M18 6L6 18"/>'),
  back: P('<path d="M15 5l-7 7 7 7"/>'),
  slim: P('<rect x="4" y="3" width="16" height="18" rx="2"/><path d="M4 16h16"/><path d="M9 8l3 3 3-3"/>'),
  full: P('<rect x="4" y="3" width="16" height="18" rx="2"/><path d="M4 11h16"/><path d="M9 17.500l3-3 3 3"/>'),
  more: P('<circle cx="5" cy="12" r="1"/><circle cx="12" cy="12" r="1"/><circle cx="19" cy="12" r="1"/>'),
  lock: P('<rect x="5" y="11" width="14" height="9" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/>'),
  key: P('<circle cx="8" cy="14" r="4"/><path d="M11 11l9-8M16 7l3 3"/>'),
};
export const icon = (n: keyof typeof ICONS) => svg(ICONS[n], 'icon');

export const face = (id: string, name = '', cls = 'face') => h('img', { class: cls, src: `./art/faces/${id}.svg`, alt: name, width: 48, height: 48, draggable: 'false' });

let toastTimer = 0;
export function toast(msg: string) {
  let el = document.querySelector<HTMLElement>('.toast');
  if (!el) {
    el = h('div', { class: 'toast', role: 'status' });
    document.body.append(el);
  }
  el.textContent = msg;
  el.classList.add('on');
  clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => el!.classList.remove('on'), 3600);
}

/** Bottom sheet on phones, centred panel on wide screens. Uses <dialog> for focus and Escape handling. */
export function sheet(title: string, body: Child, opts: { onClose?: () => void; cls?: string } = {}): { close(): void; el: HTMLDialogElement } {
  const el = h('dialog', { class: `sheet ${opts.cls ?? ''}`, 'aria-label': title });
  const close = () => el.close();
  el.append(h('header', { class: 'sheet-head' }, h('h2', null, title), h('button', { class: 'round', 'aria-label': 'Close', onclick: close }, icon('close'))), h('div', { class: 'sheet-body' }, body));
  el.addEventListener('click', (e) => {
    if (e.target === el) close();
  });
  el.addEventListener('close', () => {
    el.remove();
    opts.onClose?.();
  });
  document.body.append(el);
  el.showModal();
  return { close, el };
}

export function confirmSheet(title: string, text: string, yes: string, no = 'Go back'): Promise<boolean> {
  return new Promise((done) => {
    let ok = false;
    const s = sheet(title, [h('p', null, text), h('div', { class: 'row end' }, h('button', { class: 'btn', onclick: () => s.close() }, no), h('button', { class: 'btn primary', onclick: () => ((ok = true), s.close()) }, yes))], { onClose: () => done(ok) });
  });
}

export function toggle(label: string, help: string, on: boolean, change: (v: boolean) => void) {
  const id = `t${Math.random().toString(36).slice(2)}`;
  return h('div', { class: 'setting' }, h('label', { for: id }, h('span', null, label), help ? h('small', null, help) : null),
    h('input', { id, type: 'checkbox', class: 'switch', role: 'switch', checked: on, onchange: (e: Event) => change((e.target as HTMLInputElement).checked) }));
}

export function choice<T extends string | number>(label: string, options: { value: T; label: string }[], value: T, change: (v: T) => void) {
  const name = `c${Math.random().toString(36).slice(2)}`;
  return h('fieldset', { class: 'choice' }, h('legend', null, label), h('div', { class: 'segments' }, options.map((o) => h('label', null,
    h('input', { type: 'radio', name, checked: o.value === value, onchange: () => change(o.value) }), h('span', null, o.label)))));
}
