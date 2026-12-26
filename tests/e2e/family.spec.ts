import AxeBuilder from '@axe-core/playwright';
import type { Page } from '@playwright/test';
import { asRoot, expect, test } from './fixtures';
import { paintedColours, quick } from './play';

const SHOTS = process.env.SHOTS;
const snap = async (page: Page, name: string, fullPage = false) => {
  if (SHOTS) await page.waitForTimeout(400), await page.screenshot({ path: `${SHOTS}/${name}.png`, fullPage });
};
const check = async (page: Page, name: string) => {
  await page.waitForTimeout(250);
  const r = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa']).analyze();
  expect(r.violations.map((v) => `${name}: ${v.id} ${v.nodes[0]!.target} ${v.nodes[0]!.failureSummary}`)).toEqual([]);
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), `${name} overflows`).toBeLessThanOrEqual(0);
};
async function open(page: Page, game: string, o: { real?: boolean; players?: number; names?: string[]; starter?: number } = {}) {
  await page.goto('./#/family');
  await page.getByTestId(`family-${game}`).click();
  if (o.real) await page.getByText('With real cards', { exact: true }).click();
  if (o.players) await page.getByRole('group', { name: 'Players' }).getByText(String(o.players), { exact: true }).click();
  for (const [i, n] of (o.names ?? []).entries()) await page.getByTestId(`fname-${i + 1}`).fill(n);
  await page.getByTestId('family-start').click();
}
const ready = async (page: Page) => {
  await expect(page.locator('.felt canvas')).toBeVisible({ timeout: 60_000 });
  await expect(page.locator('.loading')).toHaveCount(0);
};
const pick = async (page: Page, cards: string) => {
  for (const c of cards.split(' ')) await page.getByTestId(`any-${/^\d+$/.test(c) ? c : '23456789TJQKA'.indexOf(c[0]!) * 4 + 'cdhs'.indexOf(c[1]!)}`).click();
};

test('the family screen, and Solitaire on screen and with real cards', async ({ page }) => {
  test.setTimeout(200_000);
  await asRoot(page);
  await quick(page);
  await page.getByTestId('tab-family').click();
  await check(page, 'family');
  await snap(page, 'family', true);
  await open(page, 'patience');
  await ready(page);
  expect((await paintedColours(page)).colours).toBeGreaterThan(15);
  await check(page, 'solitaire');
  await snap(page, 'patience');
  await expect(page.getByTestId('news')).toHaveText('0 of 52 cards up');
  await page.getByTestId('draw').click();
  await expect(page.getByTestId('score-line')).toHaveText('1 move. 23 in the stock');
  await page.getByTestId('undo').click();
  await expect(page.getByTestId('score-line')).toContainText('24 in the stock');
  for (let i = 0; i < 12; i++) {
    await page.getByTestId('hint').click();
    const at = page.locator('.tap.point');
    if (!(await at.count())) break;
    await at.first().click({ position: { x: 8, y: 6 } });
    await page.waitForTimeout(120);
  }
  await expect(page.getByTestId('score-line')).toContainText(/\d\d? moves/);
  await snap(page, 'patience-later');
  const line = await page.getByTestId('score-line').innerText();
  await page.waitForTimeout(500);
  await page.reload();
  await ready(page);
  await expect(page.getByTestId('score-line')).toHaveText(line);
  await page.getByTestId('leave').click();
  await page.getByTestId('drop').click();
  await page.getByRole('button', { name: 'Drop it' }).click();
  // Dropping clears the saved game after the screen already says it is gone, so starting the next
  // game too quickly is still offered the old save ("Replace your saved game?") and never asks for cards.
  await page.waitForTimeout(1000);

  await open(page, 'patience', { real: true });
  await pick(page, 'Kh Qs 2d 5c 9h 8s Ad');
  await ready(page);
  await page.getByTestId('col-1-0').click();
  await expect(page.getByTestId('deck')).toBeVisible();
  await expect(page.getByTestId('any-51')).toBeEnabled();
  await expect(page.getByTestId('any-46')).toBeDisabled();
  await pick(page, '3c');
  await page.getByTestId('draw').click();
  await pick(page, '4d');
  await expect(page.getByTestId('waste')).toHaveAttribute('aria-label', 'four of diamonds');
  await snap(page, 'patience-real');
});

for (const game of ['eights', 'last'] as const) test(`${game}: a whole round against the app`, async ({ page }) => {
  test.setTimeout(240_000);
  await asRoot(page);
  await quick(page);
  await open(page, game, { players: 4 });
  await ready(page);
  await expect(page.getByTestId('hint').or(page.getByTestId('again'))).toBeVisible({ timeout: 40_000 });
  await check(page, game);
  await snap(page, game);
  for (let i = 0; i < 200; i++) {
    await page.locator('[data-testid=again],[data-testid=hint]').first().waitFor({ timeout: 30_000 });
    if (await page.getByTestId('again').isVisible()) break;
    if (await page.getByTestId('draw').isEnabled()) {
      await page.getByTestId('draw').click();
      continue;
    }
    if (await page.getByTestId('pass').isEnabled() && !(await page.locator('.tap[data-testid^=card]:not([aria-disabled])').count())) {
      await page.getByTestId('pass').click();
      continue;
    }
    const fits = page.locator('.tap[data-testid^=card]:not([aria-disabled])').first();
    await fits.click({ position: { x: 6, y: 20 }, timeout: 4000 }).catch(() => {});
    if (await page.locator('.suit-pick').isVisible()) {
      if (i < 40) await snap(page, `${game}-suit`);
      await page.getByTestId('suit-2').click();
    }
  }
  await expect(page.getByTestId('news')).toContainText(/win/);
  await expect(page.getByTestId('rating')).toHaveText(/\d+/);
  await snap(page, `${game}-end`);
  await page.getByTestId('done').click();
  await expect(page.getByTestId(`family-${game}`)).toContainText('of 1');
});

test('500: bid, kitty and tricks against the app', async ({ page }) => {
  test.setTimeout(300_000);
  await asRoot(page);
  await quick(page);
  await open(page, 'five');
  await ready(page);
  const any = page.locator('[data-testid=pass],[data-testid=bury],[data-testid=deal],[data-testid=again],.tap[data-testid^=card]').first();
  let tricks = 0;
  let hands = 0;
  let mine = false;
  for (let i = 0; i < 150 && (hands < 2 || !mine); i++) {
    await any.waitFor({ timeout: 40_000 });
    if (await page.getByTestId('again').isVisible()) break;
    if (await page.getByTestId('deal').isVisible()) {
      hands++;
      await expect(page.getByTestId('news')).toContainText(/made|missed|passed/);
      await page.getByTestId('deal').click();
    } else if (await page.getByTestId('pass').isVisible()) {
      if (!mine) {
        await page.getByTestId('bid').click();
        if (i < 3) await check(page, 'bids');
        await snap(page, 'five-bids');
        const b = page.locator('.bid:not(:disabled)').first();
        await b.click();
        mine = true;
      } else await page.getByTestId('pass').click();
    } else if (await page.getByTestId('bury').isVisible()) {
      await page.getByTestId('hint').click();
      await expect(page.getByTestId('bury')).toBeEnabled();
      await snap(page, 'five-kitty');
      await page.getByTestId('bury').click();
    } else {
      await page.getByTestId('hint').click();
      const at = page.locator('.tap.point').first();
      if (tricks++ === 3) {
        await check(page, '500 table');
        await snap(page, 'five');
      }
      await at.click({ position: { x: 6, y: 20 }, timeout: 4000 }).catch(() => {});
      if (await page.locator('.suit-pick').isVisible()) await page.locator('.suit-btn').first().click();
    }
    await page.waitForTimeout(60);
  }
  expect(tricks).toBeGreaterThan(9);
});

test('500 and Last Card with real cards, and War both ways', async ({ page }) => {
  test.setTimeout(240_000);
  await asRoot(page);
  await quick(page);
  await open(page, 'five', { real: true, names: ['Dana', 'Sam', 'Lee'] });
  await ready(page);
  await pick(page, 'Jh Jd Ah Kh Qh As Ks Ad 5c 6c');
  await expect(page.getByTestId('news')).toContainText('Dana to bid');
  await page.getByTestId('pass').click();
  await page.getByTestId('pass').click();
  await page.getByTestId('bid').click();
  await page.getByTestId('bid-6-3').click();
  await expect(page.getByTestId('news')).toContainText('Lee bid 6 spades. Your bid.');
  await page.getByTestId('hint').click();
  await expect(page.getByTestId('tip')).toContainText('Bid');
  await page.getByTestId('bid').click();
  await page.getByTestId('bid-8-2').click();
  await page.getByTestId('pass').click();
  await pick(page, '52 9c 4d');
  await page.getByTestId('hint').click();
  await page.getByTestId('bury').click();
  await page.getByTestId('card-52').click({ position: { x: 6, y: 20 } });
  await expect(page.getByTestId('deck')).toBeVisible();
  await pick(page, '5h');
  await pick(page, '6h');
  await snap(page, 'five-real');
  await pick(page, '7h');
  await expect(page.getByTestId('score-line')).toContainText('1 of 8 tricks');
  await page.getByTestId('undo').click();
  await expect(page.getByTestId('they-played')).toHaveText('Lee played');

  await open(page, 'last', { real: true, players: 3, names: ['Dana', 'Sam'] });
  await ready(page);
  await check(page, 'colour picker');
  await snap(page, 'last-picker');
  await pick(page, '4 8 12 5 9 52 53');
  await pick(page, '20');
  await expect(page.getByTestId('news')).toContainText('Your turn. Match red');
  await page.getByTestId('card-4').click({ position: { x: 6, y: 20 } });
  await page.getByTestId('they-played').click();
  await pick(page, '48');
  await expect(page.getByTestId('news')).toContainText('Sam picks up 2');
  await page.getByTestId('card-8').click({ position: { x: 6, y: 20 } });
  await page.getByTestId('draw').click();
  await expect(page.getByTestId('seat-1')).toContainText('7 cards');
  await snap(page, 'last-real');

  await open(page, 'war', { real: true, names: ['Dana'] });
  await ready(page);
  await pick(page, '9h');
  await pick(page, '9c');
  await expect(page.getByTestId('news')).toContainText('War!');
  await pick(page, 'Ah');
  await pick(page, '2c');
  await expect(page.getByTestId('score-line')).toContainText('You have 31 cards');
  await page.keyboard.press('Escape');
  await page.getByTestId('leave').click();
  await page.getByTestId('save-leave').click();
  await page.getByTestId('family-war').click();
  await page.getByText('Against the app', { exact: true }).click();
  await page.getByTestId('family-start').click();
  await page.getByRole('button', { name: 'Start new game' }).click();
  await ready(page);
  await page.getByTestId('turn').click();
  await check(page, 'war');
  await snap(page, 'war');
  await page.getByTestId('fast').click();
  await expect(page.getByTestId('again')).toBeVisible({ timeout: 60_000 });
  await page.getByTestId('again').click();
  await expect(page.getByTestId('turn')).toBeVisible({ timeout: 60_000 });
});
