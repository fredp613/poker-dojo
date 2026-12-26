import type { Page } from '@playwright/test';
import { addAuthenticator, asRoot, expect, localCdn, test, TEST_BREAK_GLASS } from './fixtures';
import { finishHand, quick, startGame } from './play';

const PASS = 'password'; // the weakest one allowed

test('root invites a friend, who joins on another device with a password and passkey', async ({ page, browser, baseURL, browserName }) => {
  // The virtual authenticator is driven over CDP, which only Chromium speaks.
  test.skip(browserName !== 'chromium', 'the software passkey needs CDP');
  await asRoot(page);
  await page.getByTestId('tab-invites').click();
  await page.getByLabel('Who is it for?').fill('Sam');
  await page.getByTestId('make-invite').click();
  const link = await page.getByTestId('invite-link').inputValue();
  const code = await page.getByTestId('invite-code').innerText();
  expect(link).toContain('/poker-dojo/#/redeem/');
  expect(link).not.toContain(code);
  await expect(page.getByText('Open until')).toBeVisible();

  const device = await browser.newContext({ baseURL });
  const p = await device.newPage();
  await localCdn(p);
  const { cdp, authenticatorId } = await addAuthenticator(p);
  await p.goto(link);
  await expect(p.getByText('Your invitation is good until')).toBeVisible();
  const join = async (c: string, pw = PASS) => {
    await p.getByLabel('Invitation code').fill(c);
    await p.getByLabel('Choose a username').fill('sam');
    await p.getByLabel('Choose a password').fill(pw);
    await p.getByRole('button', { name: 'Create account and passkey' }).click();
  };
  await join(code, 'short');
  await expect(p.getByRole('alert')).toHaveText('Use at least 8 characters. You have 5.');
  await expect(p.getByLabel('Choose a password')).toBeFocused();
  await p.getByRole('button', { name: 'Show' }).click();
  await expect(p.getByLabel('Choose a password')).toHaveAttribute('type', 'text');
  await join('AAAA-AAAA');
  await expect(p.getByRole('alert')).toContainText('does not match');
  await join(code.toLowerCase());
  await expect(p.getByRole('heading', { name: 'Pick a game' })).toBeVisible();
  expect((await cdp.send('WebAuthn.getCredentials', { authenticatorId })).credentials).toHaveLength(1);
  await expect(p.getByTestId('tab-invites')).toHaveCount(0);

  // Signing back in needs both the password and the passkey.
  await p.getByTestId('tab-settings').click();
  await p.getByTestId('signout').click();
  const signIn = async (pw: string) => {
    await p.getByLabel('Username').fill('Sam');
    await p.getByLabel('Password').fill(pw);
    await p.getByRole('button', { name: 'Sign in with passkey' }).click();
  };
  await signIn('wrong password here');
  await expect(p.getByRole('alert')).toContainText('password is wrong');
  await cdp.send('WebAuthn.setUserVerified', { authenticatorId, isUserVerified: false });
  await signIn(PASS);
  await expect(p.getByRole('alert')).toBeVisible({ timeout: 60_000 });
  // A refused prompt can be retried with one tap, without typing the password again.
  await cdp.send('WebAuthn.setUserVerified', { authenticatorId, isUserVerified: true });
  await p.getByTestId('passkey-retry').click();
  await expect(p.getByRole('heading', { name: 'Pick a game' })).toBeVisible();

  // The invitation cannot be used twice here.
  await p.getByTestId('tab-settings').click();
  await p.getByTestId('signout').click();
  await p.goto(link);
  await expect(p.getByRole('alert')).toContainText('already been used');
  await device.close();
});

test('a player becomes an admin, invites someone, and that person joins', async ({ page, browser, baseURL, browserName }) => {
  // The virtual authenticator is driven over CDP, which only Chromium speaks.
  test.skip(browserName !== 'chromium', 'the software passkey needs CDP');
  const make = async (p: Page, who: string, admin = false) => {
    await p.getByTestId('tab-play').click();
    await p.getByTestId('tab-invites').click();
    await p.getByLabel('Who is it for?').fill(who);
    if (admin) await p.getByText('Admin', { exact: true }).click();
    const pw = p.getByLabel('Your password');
    if (await pw.isVisible()) await pw.fill('password');
    await p.getByTestId('make-invite').click();
    return { link: await p.getByTestId('invite-link').inputValue(), code: await p.getByTestId('invite-code').innerText() };
  };
  const join = async (link: string, code: string, name: string) => {
    const c = await browser.newContext({ baseURL });
    const p = await c.newPage();
    await localCdn(p);
    await addAuthenticator(p);
    await p.goto(link);
    await p.getByLabel('Invitation code').fill(code);
    await p.getByLabel('Choose a username').fill(name);
    await p.getByLabel('Choose a password').fill('password');
    await p.getByRole('button', { name: 'Create account and passkey' }).click();
    await expect(p.getByRole('heading', { name: 'Pick a game' })).toBeVisible();
    return p;
  };
  await asRoot(page);
  const first = await make(page, 'Pat');
  const promo = await make(page, 'Pat again', true);
  await expect(page.getByTestId('ticket')).toContainText('Admin invitation for Pat again');

  const pat = await join(first.link, first.code, 'pat@example.com');
  await expect(pat.getByTestId('tab-invites')).toHaveCount(0);
  await pat.goto(promo.link);
  await expect(pat.getByRole('heading', { name: 'Become an admin' })).toBeVisible();
  await pat.getByLabel('Invitation code').fill(promo.code);
  await pat.getByLabel('Your password').fill('not my password');
  await pat.getByRole('button', { name: 'Make me an admin' }).click();
  await expect(pat.getByRole('alert')).toContainText('not the password');
  await pat.getByLabel('Your password').fill('password');
  await pat.getByRole('button', { name: 'Make me an admin' }).click();
  await expect(pat.getByTestId('tab-invites')).toBeVisible();

  // After a reload the signing key is locked again, so the password is asked for once.
  await pat.reload();
  const third = await make(pat, 'Lee', true);
  const lee = await join(third.link, third.code, 'lee');
  await expect(lee.getByTestId('tab-invites')).toBeVisible();
  const fourth = await make(lee, 'Kim');
  const kim = await join(fourth.link, fourth.code, 'kim');
  await expect(kim.getByTestId('tab-invites')).toHaveCount(0);
  for (const p of [pat, lee, kim]) await p.context().close();
});

test('a password manager that leaves out the optional passkey fields still works', async ({ page, browser, baseURL, browserName }) => {
  // The virtual authenticator is driven over CDP, which only Chromium speaks.
  test.skip(browserName !== 'chromium', 'the software passkey needs CDP');
  await asRoot(page);
  await page.getByTestId('tab-invites').click();
  await page.getByTestId('make-invite').click();
  const link = await page.getByTestId('invite-link').inputValue();
  const code = await page.getByTestId('invite-code').innerText();
  const device = await browser.newContext({ baseURL });
  const p = await device.newPage();
  await localCdn(p);
  const { cdp, authenticatorId } = await addAuthenticator(p);
  await p.addInitScript(() => {
    for (const k of ['getPublicKey', 'getPublicKeyAlgorithm', 'getAuthenticatorData', 'getTransports']) delete (AuthenticatorAttestationResponse.prototype as unknown as Record<string, unknown>)[k];
  });
  // Signing in before joining says so, instead of blaming the password.
  await p.goto('./#/signin');
  await p.getByLabel('Username').fill('sam');
  await p.getByLabel('Password').fill('abcdef-ghijkl-mnopqr');
  await p.getByRole('button', { name: 'Sign in with passkey' }).click();
  await expect(p.getByRole('alert')).toContainText('no account called "sam"');

  await p.goto(link);
  await cdp.send('WebAuthn.setUserVerified', { authenticatorId, isUserVerified: false });
  await p.getByLabel('Invitation code').fill(code);
  await p.getByLabel('Choose a username').fill('sam');
  await p.getByLabel('Choose a password').fill('abcdef-ghijkl-mnopqr');
  await p.getByRole('button', { name: 'Create account and passkey' }).click();
  await expect(p.getByRole('alert')).toContainText('not created yet', { timeout: 60_000 });
  await cdp.send('WebAuthn.setUserVerified', { authenticatorId, isUserVerified: true });
  await p.getByTestId('passkey-retry').click();
  await expect(p.getByRole('heading', { name: 'Pick a game' })).toBeVisible();
  await p.getByTestId('tab-settings').click();
  await p.getByTestId('signout').click();
  await p.getByLabel('Username').fill('sam');
  await p.getByLabel('Password').fill('abcdef-ghijkl-mnopqr');
  await p.getByRole('button', { name: 'Sign in with passkey' }).click();
  await expect(p.getByRole('heading', { name: 'Pick a game' })).toBeVisible();
  await device.close();
});

test('a reload right after signing in keeps the account', async ({ page }) => {
  await asRoot(page);
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Pick a game' })).toBeVisible();
});

test('a bad invitation link says so', async ({ page }) => {
  await page.goto('./#/redeem/not.real');
  // The join screen asks for a passkey browser before it looks at the link, and Playwright's Linux
  // WebKit ships no WebAuthn, so there it shows "Open this in your browser" instead. Real Safari has it.
  test.skip(!(await page.evaluate(() => typeof window.PublicKeyCredential === 'function')), 'this build has no WebAuthn');
  await expect(page.getByRole('alert')).toHaveText('This invitation link is not valid. Ask for a new one.');
});

test('bad keys get clear answers', async ({ page }) => {
  await page.goto('./#/root');
  await page.getByLabel('Break-glass key').fill('ABCDE-FGHJK');
  await page.getByRole('button', { name: 'Sign in as root' }).click();
  await expect(page.getByRole('alert')).toHaveText('That break-glass key is not right.');
  // Protected screens fall back to sign-in.
  await page.goto('./#/invites');
  await expect(page.getByRole('heading', { name: 'Sign in' })).toBeVisible();
});

test('games, ratings and settings survive a reload, and move with a backup', async ({ page, browser, baseURL }) => {
  await asRoot(page);
  await quick(page);
  await startGame(page, { players: 2 });
  await finishHand(page);
  const stack = await page.getByTestId('my-stack').innerText();
  await page.waitForTimeout(700);
  await page.reload();
  await expect(page.locator('.felt canvas')).toBeVisible();
  await expect(page.getByTestId('my-stack')).toHaveText(stack);
  await page.getByTestId('leave').click();
  await page.getByTestId('save-leave').click();
  await expect(page.getByTestId('resume')).toBeVisible();
  await page.getByTestId('tab-stats').click();
  await expect(page.locator('.recent li')).toHaveCount(1); // counted once despite the reload

  await page.getByTestId('tab-settings').click();
  const [file] = await Promise.all([page.waitForEvent('download'), page.getByTestId('backup').click()]);
  const path = await file.path();
  const other = await browser.newContext({ baseURL });
  const p = await other.newPage();
  await localCdn(p);
  await p.goto('./#/signin');
  await p.locator('#restore').setInputFiles('package.json');
  await expect(p.getByRole('alert')).toContainText('not a Poker Dojo backup');
  await p.locator('#restore').setInputFiles(path);
  await expect(p.locator('.toast')).toContainText('Backup restored');
  await p.goto('./#/root');
  await p.getByLabel('Break-glass key').fill(TEST_BREAK_GLASS);
  await p.getByRole('button', { name: 'Sign in as root' }).click();
  await p.getByTestId('resume').click();
  await expect(p.getByTestId('my-stack')).toHaveText(stack);
  await other.close();
});
