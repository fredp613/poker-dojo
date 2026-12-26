import { appendFileSync, existsSync, readFileSync } from 'node:fs';
import { test as base, expect, type Page } from '@playwright/test';

/** Answers jsDelivr requests from node_modules, so tests need no internet. Integrity hashes are still enforced. */
export async function localCdn(page: Page) {
  await page.context().route('https://cdn.jsdelivr.net/**', (route) => {
    const file = `node_modules/${new URL(route.request().url()).pathname.replace('/npm/', '').replace(/@[\d.]+\//, '/')}`;
    if (!existsSync(file)) return route.fulfill({ status: 404 });
    const type = file.endsWith('js') ? 'text/javascript' : file.endsWith('.wasm') ? 'application/wasm' : file.endsWith('.css') ? 'text/css' : 'font/woff2';
    return route.fulfill({ status: 200, headers: { 'content-type': type, 'access-control-allow-origin': '*' }, body: readFileSync(file) });
  });
}

/** A software passkey that always says yes. */
export async function addAuthenticator(page: Page) {
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('WebAuthn.enable');
  const { authenticatorId } = await cdp.send('WebAuthn.addVirtualAuthenticator', { options: { protocol: 'ctap2', transport: 'internal', hasResidentKey: true, hasUserVerification: true, isUserVerified: true, automaticPresenceSimulation: true } });
  return { cdp, authenticatorId };
}

/** SAID=file writes down every text the page shows, for `npm run french` to check against the dictionary. */
const SAID = process.env.SAID;
async function record(page: Page) {
  await page.exposeFunction('dojoSaid', (list: string[]) => appendFileSync(SAID!, list.map((x) => `${JSON.stringify(x)}\n`).join('')));
  await page.addInitScript(() => {
    const seen = new Set<string>();
    let fresh: string[] = [];
    const add = (s: string | null) => {
      if (document.documentElement?.lang.startsWith('fr')) return;
      if (s?.trim() && !seen.has(s)) seen.add(s), fresh.push(s);
    };
    const walk = (n: Node) => {
      if (n instanceof Text) return n.parentElement?.closest('script,style,code,[translate=no]') ? undefined : add(n.data);
      if (!(n instanceof Element)) return;
      for (const a of ['aria-label', 'placeholder', 'title', 'alt']) add(n.getAttribute(a));
      n.childNodes.forEach(walk);
    };
    new MutationObserver((l) => l.forEach((m) => (m.type === 'childList' ? m.addedNodes.forEach(walk) : m.type === 'characterData' ? walk(m.target) : add((m.target as Element).getAttribute(m.attributeName!))))).observe(document, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ['aria-label', 'placeholder', 'title', 'alt'] });
    setInterval(() => {
      if (fresh.length) void (window as unknown as { dojoSaid(l: string[]): void }).dojoSaid(fresh.splice(0));
    }, 200);
  });
}

export const test = base.extend<{ errors: string[] }>({
  errors: [async ({ page }, use) => {
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    page.on('console', (m) => {
      if (m.type() === 'error' && !/ERR_|Failed to load resource/.test(m.text())) errors.push(m.text());
    });
    await localCdn(page);
    if (SAID) await record(page);
    await use(errors);
    expect(errors, 'the page logged errors').toEqual([]);
  }, { auto: true }],
});
export { expect };

/** Opens only the dist-e2e build, which is compiled with test-trust.json. The live site has a different root. */
export const TEST_BREAK_GLASS = readFileSync('tests/e2e/test-break-glass.txt', 'utf8').trim();

export async function asRoot(page: Page) {
  await page.goto('./#/root');
  await page.getByLabel('Break-glass key').fill(TEST_BREAK_GLASS);
  await page.getByRole('button', { name: 'Sign in as root' }).click();
  await expect(page.getByRole('heading', { name: 'Pick a game' })).toBeVisible();
}
