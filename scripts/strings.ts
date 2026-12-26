/** Lists every sentence and label a player can see, with {0} where a value goes. Used to check the translations. */
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { parseAst } from 'vite';

const files = (d: string): string[] => readdirSync(d).flatMap((f) => {
  const p = join(d, f);
  return statSync(p).isDirectory() ? files(p) : p.endsWith('.ts') ? [p] : [];
});
const SKIP_FILES = /migrations|i18n|worker|schema|store\.ts|textures|people|house3d|stage3d|cards3d|kit\.ts|pose|rng|sql\.ts|solver|ranges|draws|eval/;
/** Properties and calls whose strings nobody reads. */
const QUIET = new Set(['class', 'data-testid', 'id', 'type', 'inputmode', 'autocomplete', 'src', 'href', 'for', 'role', 'style', 'kind', 'font', 'family', 'avatar', 'bg', 'deep', 'ink', 'cls', 'key', 'rail', 'line', 'pattern', 'felt', 'room', 'loading', 'scope', 'download', 'cache', 'algorithm']);
const CALLS = /^(import|svg|word|card|P|querySelector|querySelectorAll|closest|getElementById|setProperty|add|remove|toggle|addEventListener|getContext|startsWith|includes|split|load|setAttribute|getAttribute|getPropertyValue|matchMedia|error|act3d|signal|sound|play|noise|tone|createElement|importKey|request|go|test|join|call|get)$/;
interface N {
  type: string;
  [k: string]: unknown;
}

export function strings(root = 'src'): Map<string, string> {
  const out = new Map<string, string>();
  for (const f of ['app', 'auth', 'core', 'table', 'ui'].flatMap((d) => files(join(root, d))).concat(join(root, 'main.ts'))) {
    if (SKIP_FILES.test(f)) continue;
    const visit = (n: N, up: N[]) => {
      let s: string | null = null;
      if (n.type === 'Literal' && typeof n.value === 'string') s = n.value;
      else if (n.type === 'TemplateLiteral') s = (n.quasis as { value: { cooked: string } }[]).map((q, i, a) => q.value.cooked + (i < a.length - 1 ? `{${i}}` : '')).join('');
      if (s !== null) {
        const p = [...up].reverse().find((x) => !/ConditionalExpression|LogicalExpression|ParenthesizedExpression|TSAsExpression|TSNonNull|SpreadElement|^ArrayExpression/.test(x.type))!;
        const near = up.at(-1)!;
        const prop = p.type === 'Property' ? String((p.key as N).name ?? (p.key as N).value) : '';
        const callee = p.type === 'CallExpression' ? (p.callee as N) : null;
        const call = callee ? String(callee.name ?? (callee.property as N | undefined)?.name ?? '') : '';
        const quiet = QUIET.has(prop) || (prop === 'name' && !/^[^a-z]*[A-Z0-9]/.test(s)) || /^Import|^Export|TSLiteralType|SwitchCase|MemberExpression|BinaryExpression|TSEnum/.test(p.type) && !(p.type === 'BinaryExpression' && p.operator === '+') || (near.type === 'Property' && near.key === n) || CALLS.test(call);
        const bare = s.replace(/\{\d+\}/g, '');
        const real = /[A-Za-z]{2}/.test(bare) && (/\s/.test(s.trim()) || /^[^a-z]*[A-Z][a-z’é]+/.test(s) || /^[a-z]{3,}$/.test(s)) && !/^(\.|#|\/|https?:|--|M-?\d|<|rgba?|linear|radial|translate)/.test(s) && !/[;{}]\s*$|=>|<svg|<path|px[ ,)]|var\(--|\d+px|^\w+-\w+$/.test(bare);
        if (!quiet && real && !out.has(s)) out.set(s, f);
      }
      for (const [k, v] of Object.entries(n)) {
        if (k === 'parent') continue;
        for (const c of Array.isArray(v) ? v : [v]) if (c && typeof c === 'object' && typeof (c as N).type === 'string') visit(c as N, [...up, n]);
      }
    };
    visit(parseAst(readFileSync(f, 'utf8'), { lang: 'ts' } as never) as unknown as N, []);
  }
  return out;
}
if (process.argv[1]?.endsWith('strings.ts')) {
  let last = '';
  for (const [s, f] of strings()) {
    if (f !== last) console.log(`\n## ${(last = f)}`);
    console.log(JSON.stringify(s));
  }
}
