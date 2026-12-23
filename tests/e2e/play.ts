import { expect, type Page } from '@playwright/test';

export async function startGame(page: Page, o: { game?: string; mode?: string; players?: number; level?: number; pace?: string } = {}) {
  await page.getByTestId(`game-${o.game ?? 'nlhe'}`).click();
  if (o.mode) await page.getByText(o.mode, { exact: true }).click();
  if (o.players) await page.getByRole('group', { name: 'Players' }).getByText(String(o.players), { exact: true }).click();
  if (o.level) await page.getByTestId(`level-${o.level}`).click();
  await page.getByTestId('deal').click();
  const replace = page.getByRole('button', { name: 'Start new game' });
  await expect(page.locator('.felt canvas').or(replace).first()).toBeVisible();
  if (await replace.isVisible()) await replace.click();
  await expect(page.locator('.felt canvas')).toBeVisible();
}

/** Play by pressing whatever is on offer until the hand ends. Returns the buttons pressed. */
export async function finishHand(page: Page, prefer: string[] = ['call']) {
  const pressed: string[] = [];
  const any = page.locator('[data-testid=next],[data-testid=rebuy],[data-testid=ending],[data-testid=call],[data-testid=draw],[data-testid=skip]');
  for (let i = 0; i < 80; i++) {
    await any.first().waitFor({ timeout: 30_000 });
    const id = await any.first().getAttribute('data-testid').catch(() => null);
    if (id === 'next' || id === 'rebuy' || id === 'ending') return { pressed, end: id };
    for (const p of [...prefer, 'call', 'draw', 'skip']) {
      const b = page.getByTestId(p);
      if (await b.isVisible().catch(() => false)) {
        await b.click({ timeout: 2000 }).then(() => pressed.push(p)).catch(() => {});
        break;
      }
    }
    await page.waitForTimeout(60);
  }
  throw new Error(`Hand never ended: ${pressed.join()}`);
}

export async function quick(page: Page) {
  await page.getByTestId('tab-settings').click();
  await page.getByText('Instant', { exact: true }).click();
  await page.getByTestId('tab-play').click();
}

/** The canvas is really drawn, not blank: count distinct colours in a shrunken screenshot. */
export async function paintedColours(page: Page) {
  const shot = await page.locator('.felt').screenshot();
  return page.evaluate(async (b64) => {
    const img = new Image();
    img.src = `data:image/png;base64,${b64}`;
    await img.decode();
    const c = Object.assign(document.createElement('canvas'), { width: 80, height: 80 });
    const x = c.getContext('2d')!;
    x.drawImage(img, 0, 0, 80, 80);
    const d = x.getImageData(0, 0, 80, 80).data;
    const s = new Set<number>();
    let green = 0;
    for (let i = 0; i < d.length; i += 4) {
      s.add(((d[i]! >> 4) << 8) | ((d[i + 1]! >> 4) << 4) | (d[i + 2]! >> 4));
      if (d[i + 1]! > d[i]! + 25) green++;
    }
    return { colours: s.size, felt: green / 6400 };
  }, shot.toString('base64'));
}

/** Deal until there is a betting decision to make. A hand can end first if everyone folds to us. */
export async function untilMyTurn(page: Page) {
  const ready = page.locator('[data-testid=call],[data-testid=next]').first();
  for (let i = 0; i < 12; i++) {
    await ready.waitFor({ timeout: 60_000 });
    if (await page.getByTestId('call').isVisible()) return;
    await page.getByTestId('next').click();
    await page.waitForTimeout(300);
  }
  throw new Error('Never got a turn');
}
