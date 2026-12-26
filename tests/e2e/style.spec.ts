import AxeBuilder from '@axe-core/playwright';
import { asRoot, expect, test } from './fixtures';
import { finishHand, paintedColours, quick, startGame, untilMyTurn } from './play';

const THEMES = ['twenties', 'seventies', 'highroller', 'underground', 'mafia', 'casino'];

test('every theme repaints the app, stays readable and is remembered', async ({ page }) => {
  test.setTimeout(240_000);
  await asRoot(page);
  const seen = new Set<string>();
  for (const t of THEMES) {
    await page.getByTestId('tab-settings').click();
    await page.getByTestId(`theme-${t}`).click();
    await expect(page.locator('html')).toHaveAttribute('data-theme', t);
    for (const tab of ['settings', 'play', 'casino', 'family', 'coaches']) {
      await page.getByTestId(`tab-${tab}`).click();
      const r = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa']).analyze();
      expect(r.violations.map((v) => `${t} ${tab}: ${v.id} ${v.nodes[0]!.target} ${v.nodes[0]!.failureSummary}`)).toEqual([]);
    }
    seen.add(await page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--plum')));
  }
  expect(seen.size).toBe(THEMES.length);
  await page.getByTestId('tab-settings').click();
  await page.getByTestId('theme-mafia').click();
  await page.waitForTimeout(400);
  await page.reload();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'mafia');
  await page.getByTestId('tab-play').click();
  await startGame(page, { players: 2 });
  await untilMyTurn(page);
  const r = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa']).analyze();
  expect(r.violations.map((v) => `${v.id} ${v.nodes[0]!.target} ${v.nodes[0]!.failureSummary}`)).toEqual([]);
});

test('decks: all ten load, and colour-blind mode picks the four-colour one', async ({ page }) => {
  await asRoot(page);
  await page.getByTestId('tab-settings').click();
  const decks = page.locator('.deck');
  await expect(decks).toHaveCount(10);
  for (let i = 0; i < 10; i++) {
    await decks.nth(i).scrollIntoViewIfNeeded();
    await expect.poll(() => decks.nth(i).locator('img').evaluate((x: HTMLImageElement) => x.naturalWidth)).toBe(300);
    const id = (await decks.nth(i).getAttribute('data-testid'))!;
    expect(await page.evaluate(async (d) => (await createImageBitmap(await (await fetch(`./art/${d}.webp`)).blob())).width, id)).toBe(3120);
  }
  await page.getByRole('switch', { name: /Colour-blind mode/ }).click();
  await expect(page.locator('html')).toHaveClass(/colour-safe/);
  await expect(page.getByTestId('deck-four').locator('input')).toBeChecked();
  await quick(page);
  await startGame(page, { players: 2 });
  expect((await paintedColours(page)).colours).toBeGreaterThan(40);
});

test('a game shows how far along loading is', async ({ page }) => {
  await page.addInitScript(() => {
    const seen: number[] = ((window as unknown as { seen: number[] }).seen = []);
    new MutationObserver(() => {
      const b = document.querySelector('.felt > .loading [role=progressbar]');
      if (b) seen.push(Number(b.getAttribute('aria-valuenow')));
    }).observe(document, { subtree: true, childList: true, attributes: true });
  });
  await asRoot(page);
  await startGame(page, { players: 2 });
  const seen = await page.evaluate(() => (window as unknown as { seen: number[] }).seen);
  expect(Math.max(...seen)).toBeGreaterThan(85);
  expect(seen).toEqual([...seen].sort((a, b) => a - b));
  await expect(page.locator('.loading')).toHaveCount(0);
});

test('the minimal panel keeps every move and gives the table more room', async ({ page }, info) => {
  await asRoot(page);
  await quick(page);
  await startGame(page, { players: 2, mode: 'Cash game' });
  await untilMyTurn(page);
  const height = async () => (await page.locator('.felt').boundingBox())!.height;
  const before = await height();
  await page.getByTestId('panel').click();
  await expect(page.getByTestId('amount')).toHaveCount(0);
  await expect(page.getByTestId('suggest')).toBeVisible();
  await expect.poll(height).toBeGreaterThan(before + (info.project.name === 'phone' ? 60 : 25));
  const box = page.getByTestId('amount-box');
  if (await box.isVisible()) {
    await box.fill('87');
    await expect(page.getByTestId('raise')).toContainText('$87');
    await page.getByTestId('more').click();
    await expect(page.getByTestId('raise')).not.toContainText('$87');
    await page.getByTestId('allin').click();
    await expect(page.getByTestId('raise')).toContainText('All in');
    await box.fill('1');
    await box.blur();
    await expect(box).not.toHaveValue('1');
  }
  await page.waitForTimeout(400);
  await page.reload();
  await expect(page.locator('.dock.slim')).toBeVisible();
  await page.getByTestId('panel').click();
  await expect(page.locator('.dock.slim')).toHaveCount(0);
});

test('cards can stay face down until you lift them', async ({ page }) => {
  await asRoot(page);
  await page.getByTestId('tab-settings').click();
  await page.getByRole('switch', { name: /Keep my cards face down/ }).click();
  await quick(page);
  await startGame(page, { players: 2, mode: 'Cash game' });
  await untilMyTurn(page);
  const made = page.getByTestId('made');
  await expect(made).toHaveText('Cards face down');
  const b = (await page.getByTestId('peek').boundingBox())!;
  expect(b.width).toBeGreaterThan(100);
  await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2);
  await page.mouse.down();
  await expect(made).not.toHaveText('Cards face down');
  await page.mouse.up();
  await expect(made).toHaveText('Cards face down');
  await page.getByTestId('peek').focus();
  await page.keyboard.press('Enter');
  await expect(made).not.toHaveText('Cards face down');
  await finishHand(page);
  await expect(page.getByTestId('peek')).toBeHidden();
});

test('players have moods you can read, poke and grow with', async ({ page }) => {
  await asRoot(page);
  await quick(page);
  await startGame(page, { players: 3, mode: 'Cash game' });
  await untilMyTurn(page);
  await expect(page.locator('.plate .mood')).toHaveCount(2);
  await page.getByTestId('seat-1').click();
  const sheet = page.getByTestId('player-sheet');
  await expect(sheet.getByRole('meter')).toHaveCount(6);
  await expect(page.getByTestId('rank')).toHaveText('Rookie');
  const composure = async () => Number(await sheet.getByRole('meter', { name: 'Composure' }).getAttribute('aria-valuenow'));
  const before = await composure();
  await page.getByTestId('praise').click();
  expect(await composure()).toBeGreaterThanOrEqual(before);
  await expect(page.getByTestId('needle')).toBeDisabled();
  await expect(page.getByTestId('bubble')).toHaveText(/\w/);
  await page.keyboard.press('Escape');

  await page.getByTestId('my-mood').click();
  for (const k of ['spirits', 'composure']) await page.getByTestId(`meter-${k}`).fill('4');
  await expect(page.getByTestId('mood')).toHaveText(/Angry|Nervous|Frustrated|Sad/);
  await page.keyboard.press('Escape');
  await finishHand(page);
  await page.waitForTimeout(500);
  await page.reload();
  await page.getByTestId('my-mood').click();
  await expect(sheet).toContainText(', 1 hand');
});
