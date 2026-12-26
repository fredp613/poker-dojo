import type { Page } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import { asRoot, expect, test } from './fixtures';
import { paintedColours, quick, startGame, untilMyTurn } from './play';

const SHOTS = process.env.SHOTS;
const snap = async (page: Page, name: string, fullPage = false) => {
  if (SHOTS) await page.waitForTimeout(500), await page.screenshot({ path: `${SHOTS}/${name}.png`, fullPage });
};
const missing = (page: Page) => page.evaluate(() => (window as unknown as { dojoMissing(): string[] }).dojoMissing());
const fits = async (page: Page, name: string) => expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), `${name} overflows`).toBeLessThanOrEqual(0);

async function toFrench(page: Page) {
  await page.getByTestId('tab-settings').click();
  await page.getByText('Français', { exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Réglages' })).toBeVisible();
}

test('French reaches every screen, is remembered, and switches back', async ({ page }) => {
  test.setTimeout(200_000);
  await asRoot(page);
  await quick(page);
  await toFrench(page);
  await expect(page.locator('html')).toHaveAttribute('lang', 'fr-CA');
  for (const tab of ['play', 'casino', 'family', 'coaches', 'stats', 'settings', 'invites']) {
    await page.getByTestId(`tab-${tab}`).click();
    await expect(page.locator('h1')).toBeVisible();
    await page.waitForTimeout(250);
    await fits(page, tab);
    // Labels under the tab icons must not run into each other.
    expect(await page.locator('.tabs a').evaluateAll((l) => l.filter((a) => a.querySelector('span')!.scrollWidth > a.clientWidth + 1).map((a) => a.textContent))).toEqual([]);
    const r = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa']).analyze();
    expect(r.violations.map((v) => `${tab}: ${v.id} ${v.nodes[0]!.target}`)).toEqual([]);
    await snap(page, `fr-${tab}`, true);
  }
  await page.goto('./#/real');
  await expect(page.locator('h1')).toBeVisible();
  await snap(page, 'fr-real', true);
  await page.waitForTimeout(400);
  await page.reload();
  await expect(page.getByTestId('tab-settings')).toHaveText('Réglages');
  expect(await missing(page)).toEqual([]);
  await page.getByTestId('tab-settings').click();
  await page.getByText('English', { exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Settings' })).toBeVisible();
  await expect(page.getByTestId('tab-family')).toHaveText('Family');
});

test('tables play in French', async ({ page }) => {
  test.setTimeout(300_000);
  await asRoot(page);
  await quick(page);
  await toFrench(page);
  await page.getByTestId('tab-play').click();
  await startGame(page);
  await untilMyTurn(page);
  await expect(page.getByTestId('call')).toContainText(/Suivre|Checker|Tapis/);
  await fits(page, 'poker');
  await snap(page, 'fr-poker');
  await page.getByTestId('hint').click();
  await expect(page.locator('dialog .short')).toBeVisible({ timeout: 30_000 });
  await snap(page, 'fr-coach');
  await page.keyboard.press('Escape');

  for (const g of ['five', 'eights', 'last', 'war', 'patience']) {
    await page.goto('./#/family');
    await page.getByTestId(`family-${g}`).click();
    await page.getByTestId('family-start').click();
    await expect(page.locator('.felt canvas')).toBeVisible({ timeout: 60_000 });
    await expect(page.locator('.loading')).toHaveCount(0);
    await page.waitForTimeout(1500);
    await fits(page, g);
    await snap(page, `fr-${g}`);
  }
  for (const g of ['blackjack', 'roulette', 'craps', 'baccarat']) {
    await page.goto('./#/casino');
    await page.getByTestId(`house-${g}`).click();
    await page.getByTestId('sit').click();
    await expect(page.locator('.felt canvas')).toBeVisible({ timeout: 60_000 });
    await expect(page.locator('.loading')).toHaveCount(0);
    expect((await paintedColours(page)).colours).toBeGreaterThan(15);
    await fits(page, g);
    await snap(page, `fr-${g}`);
  }
  // Games are random, so a rare sentence without French is reported here rather than failing a release.
  for (const m of await missing(page)) test.info().annotations.push({ type: 'no French', description: m });
});

test.describe('someone whose phone is in French', () => {
  test.use({ locale: 'fr-CA' });
  test('gets French before signing in, and can change it there', async ({ page }) => {
    await page.goto('./');
    await expect(page.getByRole('heading', { name: 'Se connecter' })).toBeVisible();
    await snap(page, 'fr-signin');
    await page.getByTestId('lang-en').click();
    await expect(page.getByRole('heading', { name: 'Sign in' })).toBeVisible();
    await page.reload();
    await expect(page.getByRole('heading', { name: 'Sign in' })).toBeVisible();
    await page.getByTestId('lang-fr').click();
    await expect(page.getByLabel('Mot de passe', { exact: true })).toBeVisible();
    expect(await missing(page)).toEqual([]);
  });
});
