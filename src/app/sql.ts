import type { SqlJsStatic } from 'sql.js';

interface Asset {
  url: string;
  integrity: string;
}
/** Filled in by vite.config.ts for production builds; null in development. */
declare const __SQL_JS__: { js: Asset; wasm: Asset } | null;

/** SQLite compiled to WebAssembly, fetched from the CDN and checked against a hash fixed at build time. */
export async function loadSql(progress: (share: number) => void = () => {}): Promise<SqlJsStatic> {
  if (!__SQL_JS__) {
    const [{ default: init }, wasm] = await Promise.all([import('sql.js'), import('sql.js/dist/sql-wasm.wasm?url')]);
    return init({ locateFile: () => wasm.default });
  }
  const { js, wasm } = __SQL_JS__;
  await new Promise<void>((ok, no) => {
    const s = Object.assign(document.createElement('script'), { src: js.url, integrity: js.integrity, crossOrigin: 'anonymous', onload: () => ok(), onerror: () => no(new Error('Could not load sql.js')) });
    document.head.append(s);
  });
  progress(0.4);
  const r = await fetch(wasm.url, { integrity: wasm.integrity, mode: 'cors' });
  const wasmBinary = await r.arrayBuffer();
  progress(1);
  return (globalThis as unknown as { initSqlJs: (o: object) => Promise<SqlJsStatic> }).initSqlJs({ wasmBinary });
}
