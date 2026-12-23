import { type DesignId, setSignalColors } from '../table/looks';

export type ThemeId = 'casino' | 'twenties' | 'seventies' | 'highroller' | 'underground' | 'mafia';
export interface Theme {
  id: ThemeId;
  name: string;
  blurb: string;
  /** The table that goes with it. */
  design: DesignId;
  /** Headline typeface; null keeps the house one. */
  font: { family: string; size: string } | null;
  c: { base: string; deep: string; up: string; line: string; stock: string; soft: string; gold: string; goldDark: string; coral: string; sky: string; skyDark: string; mint: string; panel: string; quiet: string; felt: [string, string, string] };
}

/** Each theme repaints every screen. Text and button pairs keep a contrast of at least 4.5 to 1. */
export const THEMES: Theme[] = [
  { id: 'casino', name: 'Casino', blurb: 'Plum carpet, teal felt, gold chips.', design: 'dojo', font: null,
    c: { base: '#2b1e3f', deep: '#21162f', up: '#3b2b54', line: '#57437a', stock: '#fbf7ee', soft: '#cfc3e0', gold: '#f6c650', goldDark: '#b88a1e', coral: '#f0785c', sky: '#8cc7f0', skyDark: '#4f86ac', mint: '#7fd0ae', panel: '#1d5d57', quiet: '#5b4a73', felt: ['#2b8a7f', '#1a5f58', '#134b47'] } },
  { id: 'twenties', name: '1920s', blurb: 'A speakeasy in emerald and brass.', design: 'deco', font: { family: 'Limelight', size: '1' },
    c: { base: '#12241f', deep: '#0b1814', up: '#1e3932', line: '#44695d', stock: '#f8efd9', soft: '#c5d0c0', gold: '#e3bf66', goldDark: '#97752a', coral: '#e88d70', sky: '#a5d6ca', skyDark: '#5f9488', mint: '#93d6a8', panel: '#5e2636', quiet: '#4c5d52', felt: ['#1f6b55', '#154a3a', '#0c2f25'] } },
  { id: 'seventies', name: '1970s', blurb: 'Shag carpet, orange felt, turquoise.', design: 'lava', font: { family: 'Shrikhand', size: '.96' },
    c: { base: '#3c2316', deep: '#2a170d', up: '#573420', line: '#865a36', stock: '#fdf0d5', soft: '#e6cda9', gold: '#f7bb33', goldDark: '#a9780f', coral: '#f47b47', sky: '#8fd6d3', skyDark: '#4b9290', mint: '#c0d26a', panel: '#84400f', quiet: '#6d4a2c', felt: ['#c9772b', '#a35a1c', '#6b370f'] } },
  { id: 'highroller', name: 'High roller', blurb: 'Private salon: burgundy, onyx, champagne.', design: 'salon', font: { family: 'Cinzel', size: '.9' },
    c: { base: '#2b0f1b', deep: '#1c0811', up: '#461b2d', line: '#7b465d', stock: '#fff6ea', soft: '#dfc7ca', gold: '#ebcd90', goldDark: '#9d7e3b', coral: '#f0917b', sky: '#c5d6ee', skyDark: '#7f93b3', mint: '#a8dbbb', panel: '#5b421d', quiet: '#694451', felt: ['#5a2036', '#3f1425', '#2a0c18'] } },
  { id: 'underground', name: 'Underground', blurb: 'Basement game. Concrete, neon, spray paint.', design: 'concrete', font: { family: 'Special Elite', size: '.95' },
    c: { base: '#161a20', deep: '#0d1015', up: '#262e38', line: '#4b5867', stock: '#f2f5f2', soft: '#b9c4cd', gold: '#ff86b7', goldDark: '#ad3b6c', coral: '#ff9763', sky: '#66e2e5', skyDark: '#2c9398', mint: '#b9f073', panel: '#432a5e', quiet: '#4a5560', felt: ['#39414b', '#262c34', '#171b20'] } },
  { id: 'mafia', name: 'Mafia', blurb: 'Pinstripes, red sauce, no questions.', design: 'backroom', font: { family: 'Playfair Display SC', size: '.96' },
    c: { base: '#1c1a1c', deep: '#111011', up: '#2f2c30', line: '#5e595f', stock: '#f5f0e6', soft: '#c8c2b9', gold: '#ec7468', goldDark: '#95352c', coral: '#f2ab6a', sky: '#dcd2bc', skyDark: '#978d77', mint: '#a6cfa6', panel: '#611d20', quiet: '#5a554e', felt: ['#6e1a1f', '#4c1115', '#2c090c'] } },
];
export const themeById = (id: string) => THEMES.find((t) => t.id === id) ?? THEMES[0]!;

/** Filled in by vite.config.ts for production builds; null in development. */
declare const __THEME_FONTS__: Record<string, { url: string; integrity: string }> | null;

const FILES: Record<string, string> = { Limelight: 'limelight/latin-400.css', Shrikhand: 'shrikhand/latin-400.css', Cinzel: 'cinzel/latin-700.css', 'Special Elite': 'special-elite/latin-400.css', 'Playfair Display SC': 'playfair-display-sc/latin-700.css' };

/** Headline fonts are fetched only for the themes that use them. */
export function themeFont(family: string) {
  const id = `font-${family.replace(/\W/g, '')}`;
  if (document.getElementById(id)) return;
  const f = __THEME_FONTS__?.[family];
  document.head.append(Object.assign(document.createElement('link'), f ? { id, rel: 'stylesheet', href: f.url, integrity: f.integrity, crossOrigin: 'anonymous' } : { id, rel: 'stylesheet', href: `/node_modules/@fontsource/${FILES[family]}` }));
}

export function applyTheme(id: ThemeId, colourSafe: boolean) {
  const t = themeById(id);
  const root = document.documentElement;
  const c = t.c;
  const set = (k: string, v: string) => root.style.setProperty(k, v);
  set('--plum', c.base), set('--plum-deep', c.deep), set('--plum-up', c.up), set('--plum-line', c.line), set('--stock', c.stock), set('--soft', c.soft);
  set('--gold', c.gold), set('--gold-dark', c.goldDark), set('--coral', c.coral), set('--sky', c.sky), set('--sky-dark', c.skyDark), set('--mint', c.mint), set('--ink', c.deep), set('--panel', c.panel), set('--quiet', c.quiet);
  c.felt.forEach((x, i) => set(`--felt${i + 1}`, x));
  set('--show', t.font ? `'${t.font.family}', var(--display)` : 'var(--display)');
  set('--show-size', t.font?.size ?? '1');
  if (t.font) themeFont(t.font.family);
  root.dataset.theme = t.id;
  root.classList.toggle('colour-safe', colourSafe);
  setSignalColors(colourSafe);
  document.querySelector<HTMLMetaElement>('meta[name=theme-color]')?.setAttribute('content', c.base);
  try {
    localStorage.setItem('theme', JSON.stringify([t.id, colourSafe])); // so the sign-in screen matches next time
  } catch {}
}
export function lastTheme() {
  try {
    const [id, safe] = JSON.parse(localStorage.getItem('theme') ?? '[]') as [ThemeId?, boolean?];
    if (id) applyTheme(id, !!safe);
  } catch {}
}
