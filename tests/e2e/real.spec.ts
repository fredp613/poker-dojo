import AxeBuilder from '@axe-core/playwright';
import type { Page } from '@playwright/test';
import { asRoot, expect, test } from './fixtures';
import { paintedColours, quick } from './play';

const SHOTS = process.env.SHOTS;
const snap = async (page: Page, name: string) => {
  if (SHOTS) await page.waitForTimeout(350), await page.screenshot({ path: `${SHOTS}/${name}.png` });
};
const check = async (page: Page, name: string) => {
  await page.waitForTimeout(250);
  const r = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa']).analyze();
  expect(r.violations.map((v) => `${name}: ${v.id} ${v.nodes[0]!.target} ${v.nodes[0]!.failureSummary}`)).toEqual([]);
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), `${name} overflows`).toBeLessThanOrEqual(0);
};
async function setUp(page: Page, names = ['Dana', 'Sam', 'Lee']) {
  await page.goto('./#/real');
  for (let i = 0; i < names.length - 3; i++) await page.getByTestId('add-player').click();
  for (const [i, n] of names.entries()) await page.getByTestId(`name-${i + 1}`).fill(n);
}
async function begin(page: Page) {
  await page.getByTestId('begin').click();
  await expect(page.locator('.felt canvas')).toBeVisible({ timeout: 60_000 });
  await expect(page.locator('.loading')).toHaveCount(0);
}
const pick = async (page: Page, cards: string) => {
  for (const c of cards.split(' ')) await page.getByTestId(`pick-${c}`).click();
};
const does = async (page: Page, who: string, button: string) => {
  await expect(page.getByTestId('news')).toContainText(`${who} to act`);
  await page.getByTestId('controls').getByTestId(button).click();
};

test('a real-life hand: names, chips, blinds, every move, the coach, a showdown and a rating', async ({ page }) => {
  test.setTimeout(300_000);
  await asRoot(page);
  await quick(page);
  await page.getByTestId('real').click();
  await setUp(page);
  await page.getByTestId('sb').fill('0.50');
  await page.getByTestId('bb').fill('1');
  await page.getByTestId('stack-1').fill('80');
  await check(page, 'setup');
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/setup.png`, fullPage: true });
  await begin(page);
  expect((await paintedColours(page)).colours).toBeGreaterThan(15);
  await expect(page.getByTestId('seat-1')).toContainText('Dana');
  await expect(page.getByTestId('seat-1')).toContainText('$80');
  await expect(page.getByTestId('level')).toHaveText('Blinds $0.50/$1');
  await snap(page, 'ready');

  await page.getByTestId('next').click();
  await expect(page.getByTestId('deck')).toBeVisible();
  await check(page, 'card picker');
  await page.getByTestId('pick-As').click();
  await snap(page, 'picker');
  await page.getByTestId('pick-Ks').click();
  await expect(page.getByTestId('made')).toContainText(/ace/i);

  // Lee bets through the panel, then takes it back and calls.
  await expect(page.getByTestId('news')).toContainText('Lee to act, $1 to call');
  await page.getByTestId('amount-box').fill('3.50');
  await expect(page.getByTestId('raise')).toContainText('$3.50');
  await snap(page, 'other-turn');
  await check(page, 'another player acts');
  await page.getByTestId('raise').click();
  await expect(page.getByTestId('seat-3')).toContainText('Raise $3.50');
  await expect(page.getByTestId('suggest')).toBeEnabled({ timeout: 60_000 });
  await snap(page, 'my-turn');
  await page.getByTestId('undo-step').click();
  await does(page, 'Lee', 'call');

  // Your turn: the coach knows your cards.
  await expect(page.getByTestId('suggest')).toBeEnabled({ timeout: 60_000 });
  await page.getByTestId('hint').click();
  await expect(page.getByTestId('advice')).toBeVisible();
  await check(page, 'coach');
  await page.keyboard.press('Escape');
  await page.getByTestId('amount-box').fill('5');
  await page.getByTestId('raise').click();

  // Tap a player further round: the one before them must have folded.
  await expect(page.getByTestId('news')).toContainText('Dana to act');
  await page.getByTestId('seat-2').click();
  await expect(page.getByTestId('pass-note')).toContainText('Dana has not acted yet. Choosing here marks that player as folded.');
  await check(page, 'player sheet');
  await snap(page, 'tap-player');
  await page.getByTestId('move-sheet').getByTestId('call').click();
  await expect(page.getByTestId('seat-1')).toContainText('Fold');
  await does(page, 'Lee', 'fold');

  // The flop opens by itself. Cards that are out cannot be picked again.
  await expect(page.getByTestId('pick-As')).toBeDisabled();
  await pick(page, 'Ah 7d 2c');
  await does(page, 'Sam', 'call');
  await expect(page.getByTestId('hint')).toBeVisible();
  await page.getByTestId('controls').getByTestId('call').click();
  await pick(page, '9h');
  await snap(page, 'board');
  await does(page, 'Sam', 'call');
  await page.getByTestId('hint').waitFor();
  await page.getByTestId('controls').getByTestId('call').click();
  await pick(page, '3s');
  await does(page, 'Sam', 'call');
  await page.getByTestId('hint').waitFor();
  await page.getByTestId('controls').getByTestId('call').click();

  await expect(page.getByTestId('showdown-sheet')).toBeVisible();
  await expect(page.getByTestId('settle')).toBeDisabled();
  await page.getByTestId('show-2').click();
  await pick(page, 'Ad Qd');
  await expect(page.getByTestId('preview')).toContainText('You win $11.50 with pair of aces');
  await check(page, 'showdown');
  await snap(page, 'showdown');
  await page.getByTestId('settle').click();
  await expect(page.getByTestId('my-stack')).toHaveText('$206.50');
  await snap(page, 'result');

  // Come back after a reload, change the blinds and a stack, and play a hand that ends early.
  await page.waitForTimeout(700);
  await page.reload();
  await expect(page.locator('.felt canvas')).toBeVisible({ timeout: 60_000 });
  await expect(page.getByTestId('my-stack')).toHaveText('$206.50');
  await page.getByTestId('edit-table').click();
  await check(page, 'table sheet');
  await snap(page, 'table-sheet');
  await page.getByTestId('next-sb').fill('1');
  await page.getByTestId('next-bb').fill('2');
  await page.getByTestId('set-blinds').click();
  await page.getByTestId('seat-1').click();
  await check(page, 'edit player');
  await page.getByTestId('add-chips').fill('20.50');
  await page.getByTestId('add-chips-go').click();
  await expect(page.getByTestId('seat-1')).toContainText('$100');
  await page.getByTestId('next').click();
  await page.getByTestId('skip-cards').click();
  await expect(page.getByTestId('level')).toHaveText('Blinds $1/$2');
  await expect(page.getByTestId('my-cards')).toHaveText('Set your cards');
  for (let i = 0; i < 3; i++) {
    await page.getByTestId('controls').getByTestId('fold').click();
    await page.waitForTimeout(150);
  }
  await expect(page.getByTestId('news')).toContainText('win');

  await page.getByTestId('leave').click();
  await page.getByTestId('end-game').click();
  await expect(page.getByTestId('ending')).toBeVisible({ timeout: 30_000 });
  await expect(page.getByTestId('rating')).toContainText(/\d{3,4} [+-]?\d+/);
  await expect(page.getByTestId('ending')).toContainText('Real table');
  await snap(page, 'ending');
  await page.getByTestId('review-game').click();
  await page.getByTestId('step-through').click();
  await expect(page.getByTestId('review-title')).toHaveText('Hand 1');
  await expect(page.locator('.felt canvas')).toBeVisible();
  for (let i = 0; i < 25 && (await page.getByTestId('step-next').innerText()) === 'Next'; i++) {
    await page.getByTestId('step-next').click();
    await page.waitForTimeout(120);
  }
  await expect(page.getByTestId('verdict')).toContainText('You win $11.50');
});

test('the coach is there all hand long', async ({ page }) => {
  test.setTimeout(200_000);
  await asRoot(page);
  await quick(page);
  await setUp(page);
  await begin(page);
  await page.getByTestId('next').click();
  await page.getByTestId('skip-cards').click();
  // Someone else to act and no cards yet: asking the coach asks for them, then answers.
  await expect(page.getByTestId('news')).toContainText('Lee to act');
  await page.getByTestId('hint').click();
  await pick(page, 'As Ad');
  await expect(page.getByTestId('advice')).toContainText(/Raise|All in/, { timeout: 60_000 });
  await expect(page.getByTestId('plan-note')).toHaveText('Your plan if Lee folds. Ask again if someone bets.');
  await expect(page.getByTestId('do-it')).toHaveCount(0);
  await check(page, 'plan');
  await snap(page, 'plan');
  await page.keyboard.press('Escape');
  await does(page, 'Lee', 'call');
  await expect(page.getByTestId('suggest')).toBeEnabled({ timeout: 60_000 });
  await page.getByTestId('controls').getByTestId('call').click();
  await expect(page.getByTestId('news')).toContainText('Dana to act');
  await page.getByTestId('hint').click();
  await expect(page.locator('.toast')).toContainText('nothing left to decide');

  // Next hand, your turn comes before you entered anything.
  await does(page, 'Dana', 'fold');
  await page.getByTestId('controls').getByTestId('call').click();
  await pick(page, 'Ah 7d 2c');
  await page.getByTestId('hint').waitFor();
  await does(page, 'Sam', 'call');
  await does(page, 'Lee', 'raise');
  await page.getByTestId('controls').getByTestId('fold').click();
  await expect(page.getByTestId('hint')).toHaveCount(0);
  await does(page, 'Sam', 'fold');
  await page.getByTestId('next').click();
  await page.getByTestId('skip-cards').click();
  await expect(page.getByTestId('news')).toContainText('Your turn');
  await snap(page, 'no-cards');
  await page.getByTestId('cards-for-coach').click();
  await pick(page, 'Ks Kd');
  await expect(page.getByTestId('suggest')).toBeEnabled({ timeout: 60_000 });
});

test('nine players in a tournament, someone knocked out by a tap on the winner', async ({ page }) => {
  test.setTimeout(300_000);
  await asRoot(page);
  await quick(page);
  await setUp(page, ['Dana', 'Sam', 'Lee', 'Ana', 'Bo', 'Christopher', 'Ed', 'Flo']);
  await page.getByText('Tournament', { exact: true }).click();
  await page.getByTestId('stack-1').fill('500');
  await expect(page.getByTestId('add-player')).toHaveCount(0);
  await begin(page);
  await expect(page.locator('.plate:visible')).toHaveCount(8);
  await page.getByTestId('next').click();
  await pick(page, 'Qs Qd');
  await snap(page, 'nine');
  for (const v of ['rail', 'table']) if (SHOTS) {
    await page.getByTestId('view').click();
    await page.getByTestId(`view-${v}`).click();
    await page.keyboard.press('Escape');
    await page.waitForTimeout(1200);
    await snap(page, `nine-${v}`);
  }
  // Everyone folds to you; Dana calls all in.
  await page.getByTestId('seat-8').click();
  await page.getByTestId('move-sheet').getByTestId('fold').click();
  await page.getByTestId('allin').click();
  await page.getByTestId('controls').getByTestId('raise').click();
  await does(page, 'Dana', 'call');
  await does(page, 'Sam', 'fold');
  await pick(page, 'Ah 7d 2c');
  await pick(page, '9h');
  await pick(page, '3s');
  await page.getByTestId('just-won').click();
  await page.getByTestId('won-0-hi-0').click();
  await expect(page.getByTestId('preview')).toContainText('You win 1,020');
  await page.getByTestId('settle').click();
  await expect(page.getByTestId('seat-1')).toContainText('Out');
  await page.getByTestId('undo-step').click();
  await expect(page.getByTestId('showdown')).toBeVisible();
  await expect(page.getByTestId('seat-1')).not.toContainText('Out');
});

test('a real table and a practice game wait side by side', async ({ page }) => {
  test.setTimeout(200_000);
  await asRoot(page);
  await quick(page);
  await page.getByTestId('deal').click();
  await expect(page.locator('.felt canvas')).toBeVisible({ timeout: 60_000 });
  await page.getByTestId('leave').click();
  await page.getByTestId('save-leave').click();
  await setUp(page);
  await begin(page);
  await page.getByTestId('next').click();
  await pick(page, 'As Ks');
  await page.getByTestId('leave').click();
  await page.getByTestId('save-leave').click();
  await page.waitForTimeout(700);
  await page.reload();
  await expect(page.getByTestId('resume')).toBeVisible();
  await check(page, 'lobby with both');
  await snap(page, 'lobby');
  await page.getByTestId('resume-real').click();
  await expect(page.getByTestId('news')).toContainText('Lee to act');
  await page.setViewportSize({ width: 750, height: 342 });
  await expect(page.getByTestId('controls').getByTestId('raise')).toBeInViewport({ ratio: 1 });
  await expect(page.getByTestId('undo-step')).toBeVisible();
  await snap(page, 'side');
  await page.getByTestId('my-cards').click();
  await page.getByTestId('pick-2c').scrollIntoViewIfNeeded();
  await pick(page, '2c 2d');
  await expect(page.getByTestId('made')).toContainText('Pair of');
});
