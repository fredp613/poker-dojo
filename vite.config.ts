import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import type { Plugin } from 'vite';
import { defineConfig } from 'vitest/config';

/**
 * Production loads the big libraries from jsDelivr. Every URL is pinned to the exact installed
 * version and paired with the SHA-384 of the file in node_modules, so a changed CDN file is refused.
 */
const version = (p: string) => JSON.parse(readFileSync(`node_modules/${p}/package.json`, 'utf8')).version as string;
const asset = (p: string, file: string) => ({
  url: `https://cdn.jsdelivr.net/npm/${p}@${version(p)}/${file}`,
  integrity: `sha384-${createHash('sha384').update(readFileSync(`node_modules/${p}/${file}`)).digest('base64')}`,
});

function cdn(): Plugin {
  const three = asset('three', 'build/three.module.js');
  const core = asset('three', 'build/three.core.js');
  const pixi = asset('pixi.js', 'dist/pixi.min.mjs');
  const fonts = [asset('@fontsource-variable/rokkitt', 'index.css'), asset('@fontsource-variable/instrument-sans', 'index.css')];
  return {
    name: 'cdn', apply: 'build',
    transformIndexHtml: () => [
      { tag: 'script', attrs: { type: 'importmap' }, injectTo: 'head-prepend', children: JSON.stringify({ imports: { three: three.url, 'pixi.js': pixi.url }, integrity: Object.fromEntries([three, core, pixi].map((a) => [a.url, a.integrity])) }) },
      { tag: 'link', attrs: { rel: 'preconnect', href: 'https://cdn.jsdelivr.net', crossorigin: '' }, injectTo: 'head' },
      ...fonts.map((f) => ({ tag: 'link', attrs: { rel: 'stylesheet', href: f.url, integrity: f.integrity, crossorigin: 'anonymous' }, injectTo: 'head' as const })),
    ],
  };
}

function devFonts(): Plugin {
  return { name: 'dev-fonts', apply: 'serve', transformIndexHtml: () => ['rokkitt', 'instrument-sans'].map((f) => ({ tag: 'link', attrs: { rel: 'stylesheet', href: `/node_modules/@fontsource-variable/${f}/index.css` } })) };
}

export default defineConfig(({ command }) => ({
  base: './',
  // End-to-end tests use a throwaway root. It goes to dist-e2e and can never reach the real build.
  resolve: process.env.E2E ? { alias: [{ find: /^.*\/config\/root-trust\.json$/, replacement: resolve('tests/e2e/test-trust.json') }] } : {},
  plugins: [cdn(), devFonts()],
  define: { __SQL_JS__: command === 'build' ? JSON.stringify({ js: asset('sql.js', 'dist/sql-wasm.js'), wasm: asset('sql.js', 'dist/sql-wasm.wasm') }) : 'null' },
  build: { target: 'es2022', rollupOptions: { external: command === 'build' ? ['three', 'pixi.js', 'sql.js', /^sql\.js\//] : [] } },
  worker: { format: 'es' },
  test: {
    include: ['tests/unit/**/*.test.ts', 'tests/server/**/*.test.ts'],
    testTimeout: 60_000,
    coverage: { provider: 'v8', include: ['src/core/**', 'src/auth/**', 'src/db/**', 'server/**'], reporter: ['text-summary', 'html'] },
  },
}));
