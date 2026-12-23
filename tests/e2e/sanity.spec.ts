import { addAuthenticator, asRoot, expect, localCdn, test } from './fixtures';
import { finishHand, paintedColours, quick, startGame } from './play';

/** The one path that must never break: invite, join with a passkey, play a hand, see the table close up. Runs before every deploy. */
test('invite, join, play', async ({ page, browser, baseURL }) => {
  await asRoot(page);
  await page.getByTestId('tab-invites').click();
  await page.getByTestId('make-invite').click();
  const link = await page.getByTestId('invite-link').inputValue();
  const code = await page.getByTestId('invite-code').innerText();

  const device = await browser.newContext({ baseURL });
  const p = await device.newPage();
  await localCdn(p);
  await addAuthenticator(p);
  await p.goto(link);
  await p.getByLabel('Invitation code').fill(code);
  await p.getByLabel('Choose a username').fill('sam');
  await p.getByLabel('Choose a password').fill('password');
  await p.getByRole('button', { name: 'Create account and passkey' }).click();
  await expect(p.getByRole('heading', { name: 'Pick a game' })).toBeVisible();
  await quick(p);
  await startGame(p, { players: 2, mode: 'Cash game' });
  await finishHand(p);
  await expect(p.locator('.felt')).toHaveAttribute('data-view', 'high');
  expect((await paintedColours(p)).felt).toBeGreaterThan(0.15);
  await p.getByTestId('view').click();
  await p.getByTestId('view-table').click();
  await p.keyboard.press('Escape');
  await expect(p.locator('.felt.people')).toBeVisible();
  expect((await paintedColours(p)).colours).toBeGreaterThan(40);
  await device.close();
});
