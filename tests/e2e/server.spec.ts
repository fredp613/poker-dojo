import { addAuthenticator, asRoot, expect, localCdn, test } from './fixtures';
import { finishHand, quick, startGame } from './play';

test('the Express build: invite, passkey, progress on the server, single use', async ({ page, browser, baseURL }) => {
  await asRoot(page);
  await page.getByTestId('tab-invites').click();
  await page.getByLabel('Who is it for?').fill('Sam');
  await page.getByTestId('make-invite').click();
  const link = await page.getByTestId('invite-link').inputValue();
  const code = await page.getByTestId('invite-code').innerText();

  const a = await browser.newContext({ baseURL });
  const p = await a.newPage();
  await localCdn(p);
  const { cdp, authenticatorId } = await addAuthenticator(p);
  await p.goto(link);
  await p.getByLabel('Invitation code').fill(code);
  await p.getByLabel('Choose a username').fill('sam');
  await p.getByLabel('Choose a password').fill('river rat on tilt');
  await p.getByLabel('Type it again').fill('river rat on tilt');
  await p.getByRole('button', { name: 'Create account and passkey' }).click();
  await expect(p.getByRole('heading', { name: 'Pick a game' })).toBeVisible();
  await quick(p);
  await startGame(p, { players: 2 });
  await finishHand(p);
  const stack = await p.getByTestId('my-stack').innerText();
  await p.waitForTimeout(400);

  // A second device with the same synced passkey sees the same game.
  const b = await browser.newContext({ baseURL });
  const q = await b.newPage();
  await localCdn(q);
  const second = await addAuthenticator(q);
  const { credentials } = await cdp.send('WebAuthn.getCredentials', { authenticatorId });
  await second.cdp.send('WebAuthn.addCredential', { authenticatorId: second.authenticatorId, credential: { ...credentials[0]!, signCount: credentials[0]!.signCount + 5 } });
  await q.goto('./#/signin');
  await q.getByLabel('Username').fill('sam');
  await q.getByLabel('Password').fill('river rat on tilt');
  await q.getByRole('button', { name: 'Sign in with passkey' }).click();
  await q.getByTestId('resume').click();
  await expect(q.getByTestId('my-stack')).toHaveText(stack);

  await page.getByTestId('tab-play').click();
  await page.getByTestId('tab-invites').click();
  await expect(page.getByText('Used by sam')).toBeVisible();
  const c = await browser.newContext({ baseURL });
  const r = await c.newPage();
  await localCdn(r);
  await r.goto(link);
  await expect(r.getByRole('alert')).toHaveText('This invitation has already been used.');

  // Cancelling the invitation locks the account out.
  await page.getByRole('button', { name: 'Cancel', exact: true }).click();
  await page.getByRole('button', { name: 'Cancel invitation' }).click();
  await expect(page.getByText('Cancelled')).toBeVisible();
  await q.reload();
  await expect(q.getByRole('heading', { name: 'Sign in' })).toBeVisible();
  await Promise.all([a, b, c].map((x) => x.close()));
});
