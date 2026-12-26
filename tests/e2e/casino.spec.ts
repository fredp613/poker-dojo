import AxeBuilder from '@axe-core/playwright';
import type { Page } from '@playwright/test';
import { asRoot, expect, test } from './fixtures';
import { paintedColours } from './play';

const SHOTS = process.env.SHOTS;
const snap = async (page: Page, name: string) => {
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/${name}.png` });
};
async function fast(page: Page) {
  await page.getByTestId('tab-settings').click();
  await page.getByText('Instant', { exact: true }).click();
  await page.locator('label', { hasText: 'Dealer’s questions' }).first().click();
}
async function sit(page: Page, game: string, level = 1, others = 3) {
  await page.goto('./#/casino');
  await page.getByTestId(`house-${game}`).click();
  await page.getByTestId(`table-${level}`).click();
  await page.getByRole('group', { name: 'Others at the table' }).getByText(String(others), { exact: true }).click();
  await page.getByTestId('sit').click();
  await expect(page.locator('.felt canvas')).toBeVisible({ timeout: 60_000 });
  await expect(page.locator('.loading')).toHaveCount(0);
}
/** Play until bets are open again. */
async function round(page: Page, first = 'stand') {
  await page.getByTestId('go').click();
  const any = page.locator('[data-testid=go],[data-testid=stand],[data-testid=insure-no],[data-testid=rebuy]');
  for (let i = 0; i < 40; i++) {
    await any.first().waitFor({ timeout: 40_000 });
    const id = await any.first().getAttribute('data-testid', { timeout: 1000 }).catch(() => null);
    if (id === 'go' || id === 'rebuy') return;
    if (id) await page.getByTestId(id === 'stand' ? first : id).click({ timeout: 1500 }).catch(() => {});
    await page.waitForTimeout(60);
  }
  throw new Error('The round never ended');
}
const money = async (page: Page) => Number((await page.getByTestId('my-stack').innerText()).replace(/[$,]/g, ''));
const check = async (page: Page, name: string) => {
  // A sheet fades in over .22s (@keyframes rise). Checked mid-fade, axe reads the felt through it
  // instead of the button's own colour, so let it settle first, as the other specs do.
  await page.waitForTimeout(250);
  const r = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa']).analyze();
  expect(r.violations.map((v) => `${name}: ${v.id} ${v.nodes[0]!.target} ${v.nodes[0]!.failureSummary}`)).toEqual([]);
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), `${name} overflows`).toBeLessThanOrEqual(0);
};

test('roulette: cover numbers, undo, spin, repeat, and come back after a reload', async ({ page }) => {
  test.setTimeout(240_000);
  await asRoot(page);
  await fast(page);
  await sit(page, 'roulette', 3);
  expect((await paintedColours(page)).colours).toBeGreaterThan(15);
  await check(page, 'roulette');
  await page.getByTestId('spot-n17').click();
  await page.getByTestId('spot-red').click();
  expect(await money(page)).toBe(490);
  await page.getByTestId('undo').click();
  expect(await money(page)).toBe(495);
  await page.getByTestId('call-orphelins').click();
  expect(await money(page)).toBe(470);
  await page.getByTestId('clear').click();
  expect(await money(page)).toBe(500);
  await page.getByTestId('spot-red').click();
  await page.getByTestId('spot-black').click();
  await expect(page.getByTestId('readout')).toContainText('0% to come out ahead');
  await round(page);
  expect([490, 495, 500]).toContain(await money(page)); // 495 is half back on zero at a French table
  await page.getByTestId('repeat').click();
  await expect(page.getByTestId('made')).toHaveText('On the table $10');
  const before = await money(page);
  await page.waitForTimeout(600);
  await page.reload();
  await expect(page.locator('.felt canvas')).toBeVisible({ timeout: 60_000 });
  expect(await money(page)).toBe(before);
  await expect(page.getByTestId('made')).toHaveText('On the table $10');
  await snap(page, 'roulette');
});

test('craps: pass line, a point, odds behind it, and bets that stay up', async ({ page }) => {
  test.setTimeout(240_000);
  await asRoot(page);
  await fast(page);
  await sit(page, 'craps', 2);
  await check(page, 'craps');
  await expect(page.getByTestId('spot-odds')).toBeDisabled();
  for (let i = 0; i < 25 && (await page.getByTestId('spot-odds').isDisabled()); i++) {
    if (await page.getByTestId('spot-pass').isEnabled() && !(await page.getByTestId('made').innerText())) await page.getByTestId('spot-pass').click();
    await round(page);
  }
  await expect(page.getByTestId('news')).toContainText('point is');
  await expect(page.locator('.box.is-on')).toHaveCount(1);
  await page.getByTestId('spot-odds').click();
  await page.getByTestId('spot-p6').click();
  const up = await page.getByTestId('made').innerText();
  expect(up).toMatch(/On the table \$\d+/);
  await snap(page, 'craps');
  await page.getByTestId('hint').click();
  await expect(page.getByTestId('advice')).toBeVisible();
  await snap(page, 'craps-advice');
  await check(page, 'craps advice');
  await page.keyboard.press('Escape');
  await round(page);
});

test('baccarat: bet, deal, and the scoreboard', async ({ page }) => {
  test.setTimeout(240_000);
  await asRoot(page);
  await fast(page);
  await sit(page, 'baccarat', 1, 4);
  await check(page, 'baccarat');
  await expect(page.getByTestId('spot-ppair')).toBeHidden(); // pair bets open at the second table
  for (let i = 0; i < 3; i++) {
    await page.getByTestId('suggest').click();
    await round(page);
    await expect(page.getByTestId('news')).toContainText(/(Player|Banker) wins, [1-9] to [0-8]|A tie at [0-9]/);
    await expect(page.getByTestId('net')).toBeVisible();
  }
  await expect(page.locator('.road i')).toHaveCount(3);
  await expect(page.getByTestId('total-player')).toBeVisible();
  await snap(page, 'baccarat');
});

test('blackjack: play hands, get marked, cash out with a rating', async ({ page }) => {
  test.setTimeout(400_000);
  await asRoot(page);
  await fast(page);
  await sit(page, 'blackjack', 1, 2);
  await check(page, 'blackjack');
  for (let i = 0; i < 12; i++) {
    await page.getByTestId('suggest').click();
    await page.getByTestId('go').click();
    for (let k = 0; k < 40; k++) {
      const any = page.locator('[data-testid=go],[data-testid=stand],[data-testid=insure-no]').first();
      await any.waitFor({ timeout: 40_000 });
      if (await page.getByTestId('go').isVisible()) break;
      if (i === 1) await snap(page, 'blackjack');
      await page.getByTestId('suggest').click({ timeout: 1500 }).catch(() => {});
      await page.waitForTimeout(60);
    }
    await expect(page.getByTestId('news')).toContainText('Dealer');
    await expect(page.locator('.coach-line')).not.toContainText('Blunder');
  }
  await page.getByTestId('leave').click();
  await page.getByTestId('end-game').click();
  await page.getByRole('button', { name: 'Cash out', exact: true }).click();
  await expect(page.getByTestId('house-ending')).toBeVisible();
  await expect(page.getByTestId('score')).toHaveText(/\d+/);
  await expect(page.getByTestId('rating')).toContainText(/\d{3,4} [+-]?\d+/);
  await page.waitForTimeout(300);
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/ending.png`, fullPage: true });
  await check(page, 'ending');
  await page.getByTestId('done').click();
  await page.getByTestId('tab-stats').click();
  await expect(page.getByRole('heading', { name: 'Finished sessions' })).toBeVisible();
  await check(page, 'casino statistics');
  await snap(page, 'stats');
});

test('the casino floor, coaches, questions and regulars', async ({ page }) => {
  test.setTimeout(240_000);
  await asRoot(page);
  await page.getByTestId('tab-casino').click();
  await check(page, 'casino floor');
  await snap(page, 'floor');
  for (const g of ['Blackjack', 'Roulette', 'Craps', 'Baccarat']) {
    await page.goto(`./#/coaches/${g.toLowerCase()}`);
    await expect(page.locator('.coach')).toHaveCount(4);
    await expect(page.locator('.coach.locked')).toHaveCount(3);
  }
  await check(page, 'casino coaches');
  await snap(page, 'coaches');
  await page.getByText('Poker', { exact: true }).last().click();
  await sit(page, 'roulette', 2, 4);
  await page.getByTestId('menu').click();
  await page.getByTestId('practice').click();
  await expect(page.getByTestId('question')).toBeVisible();
  await page.waitForTimeout(300);
  await snap(page, 'question');
  await check(page, 'question');
  await page.getByTestId('answer-0').click();
  await expect(page.getByTestId('verdict')).toContainText(/Correct|Not quite/);
  await page.getByTestId('carry-on').click();
  await page.getByTestId('seat-1').click();
  await expect(page.getByTestId('special')).toBeVisible();
  await page.waitForTimeout(300);
  await snap(page, 'regular');
  await check(page, 'regular');
});

test('casino tables fit a phone on its side', async ({ page }, info) => {
  test.skip(info.project.name !== 'phone');
  test.setTimeout(240_000);
  await asRoot(page);
  await page.setViewportSize({ width: 750, height: 342 });
  for (const g of ['roulette', 'craps', 'baccarat', 'blackjack']) {
    await sit(page, g, g === 'roulette' ? 3 : 1);
    await expect(page.getByTestId('go')).toBeInViewport({ ratio: 1 });
    await page.waitForTimeout(500);
    await snap(page, `side-${g}`);
    await page.getByTestId('leave').click();
    await page.getByTestId('save-leave').click();
  }
  await expect(page.getByTestId('resume-craps')).toBeVisible();
});

test('casino tables stay readable in every theme', async ({ page }, info) => {
  test.skip(info.project.name !== 'desktop');
  test.setTimeout(400_000);
  await asRoot(page);
  for (const t of ['twenties', 'seventies', 'highroller', 'underground', 'mafia']) {
    await page.getByTestId('tab-settings').click();
    await page.getByTestId(`theme-${t}`).click();
    for (const g of ['craps', 'roulette', 'baccarat', 'blackjack']) {
      await sit(page, g, 1, 2);
      await page.getByTestId('suggest').click();
      await check(page, `${t} ${g}`);
      await page.waitForTimeout(400);
      await snap(page, `${t}-${g}`);
      await page.getByTestId('leave').click();
      await page.getByTestId('save-leave').click();
      const row = page.getByTestId(`resume-${g}`);
      await expect(row).toBeVisible();
      await row.click();
      await expect(page.getByTestId('go')).toBeVisible({ timeout: 60_000 });
      await page.getByTestId('leave').click();
      await page.getByTestId('end-game').click();
      await expect(page.getByTestId('sit')).toBeVisible();
    }
  }
});
