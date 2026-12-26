/**
 * Turns the English the app is written in into another language. Pure: no DOM.
 * The dictionary is keyed by the English text. {0}, {1}… stand for the parts that change, and each part is
 * translated in turn, so "Walt wins with a flush" needs only "{0} wins with {1}" and "a flush".
 */
export interface Translator {
  (s: string): string;
  /** Text that had no translation, for the tests. */
  missed: Set<string>;
}
export interface Language {
  words: Record<string, string>;
  /** Spacing, numbers and money, done last. */
  finish(s: string): string;
}

const key = (s: string) => s.replace(/['‘]/g, '’').replace(/\s+/g, ' ').trim();
const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
interface Pattern {
  re: RegExp;
  order: number[];
  out: string;
  probe: string;
}

/** `names` are what people typed or are called: they pass through untouched. */
export function translator(lang: Language, names: Set<string>): Translator {
  const exact = new Map<string, string>();
  const patterns: (Pattern & { weight: number })[] = [];
  for (const [en, to] of Object.entries(lang.words)) {
    const k = key(en);
    if (!/\{\d\}/.test(k)) {
      exact.set(k, to.trim());
      continue;
    }
    const parts = k.split(/\{(\d)\}/);
    const order: number[] = [];
    let re = '';
    parts.forEach((p, i) => {
      if (i % 2) {
        order.push(Number(p));
        re += '(.*?)';
      } else re += escape(p);
    });
    const text = parts.filter((_, i) => i % 2 === 0);
    patterns.push({ re: new RegExp(`^${re}$`, 's'), order, out: to.trim(), weight: text.join('').length, probe: text.reduce((a, b) => (b.length > a.length ? b : a), '') });
  }
  patterns.sort((a, b) => b.weight - a.weight);

  const cache = new Map<string, { text: string; miss: string[] }>();
  /** Cards read out one after another. */
  const LIST = /^\w+ of (spades|hearts|diamonds|clubs)(, \w+ of (spades|hearts|diamonds|clubs))+\.?$/;
  const DATE = /^\d{1,2} (janv|févr|mars|avr|mai|juin|juill|août|sept|oct|nov|déc)\.?( \d{4})?$/;
  const CARDS = /^([2-9TJQKA][cdhs]\s?)+$/;
  const plain = (s: string) => DATE.test(s) || CARDS.test(s) || !/\p{L}{2}/u.test(s.replace(/\b(bb|NT|vs|ID|OK|CFR|MB)\b/g, ''));

  function find(raw: string, depth: number): { text: string; miss: string[] } {
    const s = key(raw);
    const hit = cache.get(s);
    if (hit) return hit;
    const done = (text: string, miss: string[] = []) => {
      const r = { text, miss };
      if (cache.size > 6000) cache.clear();
      cache.set(s, r);
      return r;
    };
    if (names.has(s)) return done(s);
    const e = exact.get(s);
    if (e !== undefined) return done(e);
    const small = exact.get(s.charAt(0).toLowerCase() + s.slice(1));
    if (small !== undefined && s.length > 1 && !names.has(s)) return done(small.charAt(0).toUpperCase() + small.slice(1));
    if (plain(s)) return done(s);
    // Not cached: the same words may be reached by a shorter way.
    if (depth > 6) return { text: s, miss: [s] };
    // Several sentences: some lines in the dictionary cover two or three together, so find the best way to group them.
    const all = s.split(/(?<=[.!?…])\s+/);
    if (all.length > 1 && all.length < 14) {
      const from: { text: string; miss: string[] }[] = [];
      from[all.length] = { text: '', miss: [] };
      for (let i = all.length - 1; i >= 0; i--) for (let n = Math.min(4, all.length - i); n > 0; n--) {
        if (n === all.length) continue;
        const a = find1(all.slice(i, i + n).join(' '), depth + 1, n > 1);
        const b = from[i + n]!;
        const miss = [...a.miss, ...b.miss];
        if (!from[i] || miss.join('').length < from[i]!.miss.join('').length) from[i] = { text: b.text ? `${a.text} ${b.text}` : a.text, miss };
      }
      const whole = find1(s, depth, true);
      const split = from[0]!;
      return whole.miss.join('').length <= split.miss.join('').length ? done(whole.text, whole.miss) : done(split.text, split.miss);
    }
    return find1(s, depth, false);
  }

  /** One sentence, or several that belong to one line of the dictionary (`group`). */
  function find1(s: string, depth: number, group: boolean): { text: string; miss: string[] } {
    const hit = !group && cache.get(s);
    if (hit) return hit;
    const done = (text: string, miss: string[] = []) => {
      const r = { text, miss };
      if (!group) cache.set(s, r);
      return r;
    };
    const e = exact.get(s);
    if (e !== undefined) return done(e);
    if (!group && (names.has(s) || plain(s))) return done(s);
    if (LIST.test(s)) {
      const r = s.replace(/\.$/, '').split(', ').map((x) => find(x, 1));
      return done(r.map((x) => x.text).join(', ') + (s.endsWith('.') ? '.' : ''), r.flatMap((x) => x.miss));
    }
    let best: { text: string; miss: string[] } | null = null;
    const cost = (m: string[]) => m.reduce((a, x) => a + x.length, 0);
    const offer = (r: { text: string; miss: string[] }) => {
      if (!best || cost(r.miss) < cost(best.miss)) best = r;
      return best.miss.length === 0;
    };
    const run = (p: Pattern) => {
      const m = p.re.exec(s);
      if (!m) return false;
      const miss: string[] = [];
      const got: string[] = [];
      p.order.forEach((n, i) => {
        const part = m[i + 1]!;
        const r = part.trim() ? find(part, depth + 1) : { text: '', miss: [] };
        miss.push(...r.miss);
        // Keep the spaces and commas that joined this part to the next.
        got[n] = (/^\s/.test(part) ? ' ' : '') + r.text + (/\s$/.test(part) ? ' ' : '');
      });
      // Mid-sentence in English, so mid-sentence in the translation.
      const out = /^[a-z]/.test(s) && !p.out.startsWith('{') ? p.out.charAt(0).toLowerCase() + p.out.slice(1) : p.out;
      return offer({ text: out.replace(/\{(\d)\}/g, (_, n: string) => got[Number(n)] ?? ''), miss });
    };
    const pieces = (list: string[], joint: string) => {
      if (list.length < 2) return false;
      const r = list.map((x) => find(x, depth + 1));
      return offer({ text: r.map((x) => x.text).join(joint), miss: r.flatMap((x) => x.miss) });
    };
    let tries = 0;
    for (const p of patterns) if (s.includes(p.probe) && p.re.test(s) && tries++ < 14 && run(p)) return done(best!.text);
    if (group) return best ? done((best as { text: string }).text, (best as { miss: string[] }).miss) : done(s, [s]);
    if (pieces(s.split(/,\s+/), ', ')) return done(best!.text);
    if (/^,\s/.test(s)) {
      const r = find(s.slice(1), depth + 1);
      if (offer({ text: `, ${r.text}`, miss: r.miss })) return done(best!.text);
    }
    const tail = /^(.*\S)([.:!?])$/s.exec(s);
    if (tail) {
      const r = find(tail[1]!, depth + 1);
      if (offer({ text: r.text + tail[2], miss: r.miss })) return done(best!.text);
    }
    if (/^[a-z]/.test(s)) {
      // A label used in the middle of a sentence.
      const r = find(s.charAt(0).toUpperCase() + s.slice(1), depth + 1);
      if (offer({ text: r.text.charAt(0).toLowerCase() + r.text.slice(1), miss: r.miss })) return done(best!.text);
    }
    offer({ text: s, miss: [s] });
    return done(best!.text, best!.miss);
  }

  const missed = new Set<string>();
  return Object.assign((s: string) => {
    if (!s.trim()) return s;
    const r = find(s, 0);
    for (const m of r.miss) if (missed.size < 5000) missed.add(`${m}  <  ${s.trim()}`);
    return (/^\s/.test(s) ? ' ' : '') + lang.finish(r.text) + (/\s$/.test(s) ? ' ' : '');
  }, { missed });
}
