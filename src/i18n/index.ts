import { type Translator, translator } from './translate';

export type Lang = 'en' | 'fr';
export const LANGS: { id: Lang; name: string }[] = [{ id: 'en', name: 'English' }, { id: 'fr', name: 'Français' }];
const KEY = 'dojo-lang';
const ATTRS = ['aria-label', 'placeholder', 'title', 'alt'];
const SKIP = 'script,style,code,textarea,[translate=no]';

let lang: Lang = 'en';
let say: Translator | null = null;
const names = new Set<string>();
/** What each piece of text said in English, and what we put there instead. */
const texts = new WeakMap<Node, { from: string; to: string }>();
const attrs = new WeakMap<Element, Record<string, { from: string; to: string }>>();

/** The language to start in: the last one used on this device, or the browser's. */
export function firstLang(): Lang {
  try {
    const kept = localStorage.getItem(KEY);
    if (kept === 'en' || kept === 'fr') return kept;
  } catch { /* private window */ }
  return /^fr\b/i.test(navigator.language) ? 'fr' : 'en';
}
export const language = () => lang;
/** For words drawn on the table and anything else outside the page. */
export const tr = (s: string) => (say ? say(s) : s);
export const locale = () => (lang === 'fr' ? 'fr-CA' : 'en-CA');
/** Names people chose are never translated, even when they are also words. */
export function keepName(...list: (string | undefined | null)[]) {
  for (const n of list) if (n?.trim()) names.add(n.trim().replace(/['‘]/g, '’').replace(/\s+/g, ' '));
}
/** Every name in a saved game: seats at a real table, family players. */
export function keepNamesIn(x: unknown, depth = 0) {
  if (!x || typeof x !== 'object' || depth > 7) return;
  if (Array.isArray(x)) {
    if (typeof x[0] !== 'number') for (const v of x) keepNamesIn(v, depth + 1);
    return;
  }
  for (const [k, v] of Object.entries(x)) if (k === 'name' && typeof v === 'string') keepName(v);
    else keepNamesIn(v, depth + 1);
}
export const missing = () => [...(say?.missed ?? [])];

function text(n: Text) {
  const seen = texts.get(n);
  if (seen && n.data === seen.to && say) return;
  if (n.parentElement?.closest(SKIP)) return;
  const from = seen && n.data === seen.to ? seen.from : n.data;
  const to = tr(from);
  texts.set(n, { from, to });
  if (to !== n.data) n.data = to;
}
function attr(el: Element, a: string) {
  const now = el.getAttribute(a);
  if (!now || el.closest('[translate=no]')) return;
  const all = attrs.get(el) ?? {};
  const seen = all[a];
  if (seen && now === seen.to && say) return;
  const from = seen && now === seen.to ? seen.from : now;
  const to = tr(from);
  all[a] = { from, to };
  attrs.set(el, all);
  if (to !== now) el.setAttribute(a, to);
}
function walk(n: Node) {
  if (n instanceof Text) return text(n);
  if (!(n instanceof Element)) return;
  if (n.matches('script,style')) return;
  for (const a of ATTRS) if (n.hasAttribute(a)) attr(n, a);
  for (const c of [...n.childNodes]) walk(c);
}

const watcher = new MutationObserver((list) => {
  for (const m of list) {
    if (m.type === 'childList') m.addedNodes.forEach(walk);
    else if (m.type === 'characterData') text(m.target as Text);
    else attr(m.target as Element, m.attributeName!);
  }
});

/** Switches the whole page, there and then. Pages in English pay nothing for this. */
export async function setLanguage(next: Lang) {
  try {
    localStorage.setItem(KEY, next);
  } catch { /* private window */ }
  if (next === lang) return;
  const dict = next === 'fr' ? (await import('./fr')).FR : null;
  watcher.disconnect();
  if (lang !== 'en') {
    // Back to the English first, so every language starts from the same text.
    say = null;
    walk(document.body);
  }
  lang = next;
  document.documentElement.lang = next === 'fr' ? 'fr-CA' : 'en';
  if (!dict) return;
  say = translator(dict, names);
  walk(document.body);
  watcher.observe(document.body, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ATTRS });
}
