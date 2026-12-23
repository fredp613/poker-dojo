import { asRoot, expect, test } from './fixtures';
import { finishHand, paintedColours, quick, startGame, untilMyTurn } from './play';

const GAMES = ['nlhe', 'plo', 'plo8', 'short', 'lhe', 'stud', 'razz', 'plo5', 'draw5', 'td27'];

const LOOKS = ['high', 'stand', 'rail', 'seat', 'table'];

test('every game plays a full hand, across all five views', async ({ page }) => {
  test.setTimeout(400_000);
  await asRoot(page);
  await quick(page);
  for (const [i, game] of GAMES.entries()) {
    await test.step(game, async () => {
      // Cash, so that losing everything on one hand offers a rebuy instead of ending the game.
      await startGame(page, { game, players: 4, mode: 'Cash game' });
      const view = LOOKS[i % LOOKS.length]!;
      await page.getByTestId('view').click();
      await page.getByTestId(`view-${view}`).click();
      await page.keyboard.press('Escape');
      await expect(page.locator('.felt')).toHaveAttribute('data-view', view);
      await expect(page.locator('.felt.people')).toHaveCount(i % 5 > 1 ? 1 : 0);
      await finishHand(page);
      const p = await paintedColours(page);
      expect(p.colours, 'canvas is drawn').toBeGreaterThan(40);
      expect(p.felt, 'felt is visible').toBeGreaterThan(0.03);
      await expect(page.getByTestId('news')).toContainText(/wins? /);
      await page.getByTestId('leave').click();
      await page.getByTestId('save-leave').click();
    });
  }
});

test('view and design can be tried in a game and kept as the default', async ({ page }) => {
  await asRoot(page);
  await quick(page);
  await startGame(page, { players: 3 });
  await expect(page.locator('.felt')).toHaveAttribute('data-view', 'high');
  await page.getByTestId('view').click();
  await expect(page.getByTestId('keep-look')).toBeDisabled();
  await page.getByTestId('view-table').click();
  await page.getByTestId('design-ruby').click();
  await expect(page.locator('.felt')).toHaveAttribute('data-view', 'table');
  await page.keyboard.press('Escape');
  // Kept for this game after a reload, but not yet the default.
  await untilMyTurn(page);
  await page.waitForTimeout(400);
  await page.reload();
  await expect(page.locator('.felt')).toHaveAttribute('data-view', 'table');
  await page.getByTestId('view').click();
  await page.getByTestId('keep-look').click();
  await expect(page.getByTestId('keep-look')).toHaveText('This is your default');
  await page.keyboard.press('Escape');
  await page.getByTestId('leave').click();
  await page.getByTestId('save-leave').click();
  await startGame(page, { players: 2 });
  await expect(page.locator('.felt')).toHaveAttribute('data-view', 'table');
});

test('who raised, called and folded is spelled out', async ({ page }) => {
  await asRoot(page);
  await quick(page);
  await startGame(page, { players: 6, level: 1, mode: 'Cash game' });
  const seen = new Set<string>();
  for (let i = 0; i < 60 && seen.size < 3; i++) {
    await untilMyTurn(page);
    await expect(page.getByTestId('news')).toHaveText(/\S/);
    for (const [kind, words] of [['raise', /^(Raise|Bet) \$\d/], ['call', /^Call \$\d/], ['fold', /^Fold$/]] as const) {
      if (!(await page.locator(`.plate.is-${kind}`).count())) continue;
      await expect(page.locator(`.plate.is-${kind}`).first()).toBeVisible();
      await expect(page.locator(`.note.${kind}`).first()).toHaveText(words);
      seen.add(kind);
    }
    await page.getByTestId('call').click();
    if (await page.getByTestId('skip').isVisible().catch(() => false)) await page.getByTestId('skip').click().catch(() => {});
  }
  expect([...seen].sort()).toEqual(['call', 'fold', 'raise']);
});

test('odds, hint, grading and review', async ({ page }) => {
  await asRoot(page);
  await startGame(page, { players: 2, level: 3 });
  await untilMyTurn(page);
  await expect(page.getByTestId('readout')).toContainText(/\d+% win/);
  await expect(page.getByRole('meter')).toHaveAttribute('aria-valuenow', /\d+/);
  await page.getByRole('button', { name: 'Details' }).click();
  await expect(page.getByRole('heading', { name: 'Where your hand ends up' })).toBeVisible();
  await page.keyboard.press('Escape');
  await page.getByTestId('hint').click();
  await expect(page.getByTestId('advice')).toHaveText(/Fold|Check|Call|Bet|Raise|All in/);
  await expect(page.getByTestId('reasons').locator('dt')).toContainText(['Your hand', 'What they may have', 'Why not something else']);
  await page.keyboard.press('Escape');
  // The same pick is on a button beside the bet sizes.
  const tip = page.getByTestId('suggest');
  await expect(tip).toBeEnabled();
  await expect(tip).toHaveText(/Fold|Check|Call|Bet|Raise|All in/);
  await tip.click();
  await finishHand(page);
  await expect(page.getByTestId('grade').first()).toBeVisible();
  await page.getByTestId('review').click();
  await expect(page.getByRole('heading', { name: 'Hand review' })).toBeVisible();
  await expect(page.locator('.review li').first()).toContainText('You chose');
  await page.getByTestId('replay').click();
  await expect(page.getByTestId('player')).toBeVisible();
  await expect(page.getByTestId('verdict').getByTestId('grade')).toBeVisible();
  await page.getByTestId('review-back').click();
  await expect(page.getByTestId('next')).toBeVisible(); // back at the table, game intact
});

test('raising: slider, presets and all-in', async ({ page }) => {
  await asRoot(page);
  await quick(page);
  await startGame(page, { players: 2 });
  await untilMyTurn(page);
  const before = await page.getByTestId('raise').innerText();
  await page.getByRole('button', { name: 'Pot', exact: true }).click();
  await expect(page.getByTestId('raise')).not.toHaveText(before);
  await page.getByTestId('amount').focus();
  await page.keyboard.press('End');
  await expect(page.getByTestId('raise')).toContainText('All in');
  await page.getByTestId('raise').click();
  await finishHand(page);
});

test('swapping cards in a draw game', async ({ page }) => {
  await asRoot(page);
  await quick(page);
  await startGame(page, { game: 'td27', players: 2 });
  const cards = () => page.getByTestId('cards').innerText().then((t) => t.split('Board')[0]);
  for (let i = 0; i < 30 && !(await page.getByTestId('draw').isVisible()); i++) {
    for (const id of ['next', 'call']) if (await page.getByTestId(id).isVisible()) await page.getByTestId(id).click().catch(() => {});
    await page.waitForTimeout(250);
  }
  const before = await cards();
  await page.getByTestId('card-0').click();
  await page.getByTestId('card-2').click();
  await expect(page.getByTestId('card-0')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByTestId('draw')).toHaveText('Swap 2');
  await page.getByTestId('draw').click();
  await expect.poll(cards).not.toBe(before);
});

test('a tournament runs to the end, rates the player and shows statistics', async ({ page }) => {
  test.setTimeout(300_000);
  await asRoot(page);
  await quick(page);
  await startGame(page, { players: 2, level: 1 });
  let end = '';
  for (let i = 0; i < 60 && end !== 'ending'; i++) {
    if (await page.getByTestId('raise').isVisible()) {
      await page.getByTestId('allin').click().catch(() => {});
    }
    ({ end } = await finishHand(page, ['raise']));
    if (end === 'next') await page.getByTestId('next').click();
  }
  await expect(page.getByTestId('ending')).toBeVisible();
  await expect(page.getByTestId('rating')).toHaveText(/\d+ [+-]\d+/);
  await expect(page.getByTestId('score')).toHaveText(/^\d+$/);
  // Review: summary, key moments, then step through on the table.
  await page.getByTestId('review-game').click();
  await expect(page.getByTestId('review-accuracy')).toHaveText(/\d+%/);
  await expect(page.getByTestId('takeaways')).not.toBeEmpty();
  await page.getByTestId('step-through').click();
  await expect(page.getByTestId('review-title')).toHaveText('Hand 1');
  await expect(page.locator('.felt canvas')).toBeVisible();
  await page.getByTestId('open-cards').click();
  for (let i = 0; i < 40 && !/wins? /.test(await page.getByTestId('verdict').innerText()); i++) {
    await page.getByTestId('step-next').click();
    await page.waitForTimeout(120);
  }
  await expect(page.getByTestId('verdict')).toContainText(/wins? .*(gained|lost)/s);
  await page.getByTestId('step-back').click();
  await expect(page.getByTestId('verdict')).not.toContainText('big blinds.');
  await page.getByTestId('review-back').click();
  await expect(page.getByRole('heading', { name: 'Game review' })).toBeVisible();
  await page.getByTestId('tab-stats').click();
  await expect(page.getByTestId('accuracy')).toHaveText(/\d+%/);
  await expect(page.locator('.chart')).toBeVisible();
  await page.getByTestId('tab-play').click();
  await expect(page.getByTestId('resume')).toHaveCount(0);
});

test('cash game: play money, cash out, separate rating', async ({ page }) => {
  await asRoot(page);
  await quick(page);
  await startGame(page, { mode: 'Cash game', players: 3 });
  await expect(page.getByTestId('level')).toContainText('$5/$10');
  await finishHand(page);
  await page.getByTestId('leave').click();
  await page.getByTestId('end-game').click();
  await expect(page.getByTestId('ending')).toContainText('Cash rating');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(/(Up|Down) [\d.]+ big blinds/);
});

test('coaches are ranked and locked until earned', async ({ page }) => {
  await asRoot(page);
  await page.getByTestId('tab-coaches').click();
  await expect(page.locator('.coach')).toHaveCount(8);
  await expect(page.locator('.coach.locked')).toHaveCount(7);
  await expect(page.getByTestId('coach-vesna')).toContainText('1850');
});
