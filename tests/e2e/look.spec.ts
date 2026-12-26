import AxeBuilder from '@axe-core/playwright';
import { asRoot, expect, test } from './fixtures';
import { startGame, untilMyTurn } from './play';

test('screens pass automated accessibility checks and never scroll sideways', async ({ page }) => {
  const check = async (name: string) => {
    const r = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa']).analyze();
    expect(r.violations.map((v) => `${name}: ${v.id} ${v.nodes[0]!.target} ${v.nodes[0]!.failureSummary}`)).toEqual([]);
    const wide = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
    expect(wide, `${name} overflows`).toBeLessThanOrEqual(0);
  };
  await page.goto('./#/signin');
  await expect(page.getByRole('heading', { name: 'Sign in' })).toBeVisible();
  await check('sign in');
  await asRoot(page);
  await check('lobby');
  for (const t of ['coaches', 'stats', 'settings', 'invites']) {
    await page.getByTestId(`tab-${t}`).click();
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    await page.waitForTimeout(300);
    await check(t);
  }
  await page.getByTestId('tab-play').click();
  await startGame(page, { players: 6 });
  await untilMyTurn(page);
  await page.waitForTimeout(500);
  await check('table');
  await page.getByTestId('hint').click();
  await expect(page.getByTestId('advice')).toBeVisible();
  await page.waitForTimeout(300);
  await check('hint');
});

test('the table fits when a phone is turned on its side', async ({ page }, info) => {
  test.skip(info.project.name !== 'phone');
  await asRoot(page);
  await startGame(page, { players: 6 });
  await page.setViewportSize({ width: 750, height: 342 });
  await untilMyTurn(page);
  await expect(page.getByTestId('call')).toBeInViewport();
  const box = (await page.locator('.felt').boundingBox())!;
  expect(box.height).toBeGreaterThan(200);
});

test('works offline after the first visit', async ({ page, context, browserName }) => {
  // Playwright's WebKit throws an internal error on a reload while offline, so the service worker is checked in Chromium.
  test.skip(browserName === 'webkit', 'offline emulation is broken in Playwright WebKit');
  await asRoot(page);
  await page.evaluate(() => navigator.serviceWorker.ready);
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Pick a game' })).toBeVisible();
  await startGame(page, { players: 2 });
  await page.waitForTimeout(800);
  await context.setOffline(true);
  await page.reload();
  await expect(page.locator('.felt canvas')).toBeVisible();
});
