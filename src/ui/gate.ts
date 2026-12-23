import { startAuthentication, startRegistration } from '@simplewebauthn/browser';
import { type Backend, type Me, UserError } from '../app/backend';
import { unlockRoot } from '../auth/crypto';
import { passwordProblem, usernameProblem } from '../auth/rules';
import trust from '../config/root-trust.json';
import { h, toast } from './dom';
import { rememberKey } from './invites';

const problem = () => h('p', { class: 'problem', role: 'alert', hidden: true });
const say = (el: HTMLElement, m: string) => {
  el.textContent = m;
  el.hidden = !m;
};
function explain(e: unknown): string {
  if (e instanceof UserError) return e.message;
  const n = (e as Error)?.name;
  if (n === 'NotAllowedError' || n === 'AbortError') return 'The passkey step was cancelled or timed out. Try again.';
  if (n === 'InvalidStateError') return 'This device already has a passkey for that account.';
  console.error(e);
  return (e as Error)?.message || 'Something went wrong. Try again.';
}

/**
 * Safari only opens the passkey prompt straight after a tap, and hashing a password takes long
 * enough to lose that. When a prompt is refused or cancelled, offer a button that opens it at once.
 */
async function withRetry<T>(form: HTMLFormElement, err: HTMLElement, label: string, ask: () => Promise<T>): Promise<T> {
  try {
    return await ask();
  } catch (e) {
    if ((e as Error)?.name !== 'NotAllowedError') throw e;
  }
  say(err, 'Your device did not open the passkey step, or it was cancelled.');
  return new Promise((ok, no) => {
    const b = h('button', { class: 'btn primary', type: 'button', 'data-testid': 'passkey-retry', onclick: () => {
      say(err, '');
      ask().then((x) => (b.remove(), ok(x)), (e) => {
        if ((e as Error)?.name === 'NotAllowedError') return say(err, explain(e));
        b.remove();
        no(e);
      });
    } }, label);
    form.append(b);
  });
}

function working(form: HTMLFormElement, on: boolean, text = '') {
  const b = form.querySelector<HTMLButtonElement>('button[type=submit]')!;
  if (on) {
    b.dataset.label = b.textContent!;
    b.textContent = text;
  } else b.textContent = b.dataset.label ?? b.textContent;
  form.querySelectorAll('button, input').forEach((x) => ((x as HTMLButtonElement).disabled = on));
}

const frame = (...kids: (Node | null)[]) => h('main', { class: 'gate' },
  h('div', { class: 'gate-art', 'aria-hidden': 'true' }, [51, 46, 41, 36, 34].map((c, i) => h('i', { style: { '--i': i, 'background-position': `${((c % 13) / 12) * 100}% ${(Math.floor(c / 13) / 4) * 100}%` } }))),
  h('div', { class: 'gate-panel' }, h('p', { class: 'wordmark' }, 'Poker Dojo'), kids));

export function signInScreen(api: Backend, enter: (m: Me) => Promise<void>, go: (r: string) => void) {
  const err = problem();
  const form = h('form', { class: 'form', onsubmit: async (e: Event) => {
    e.preventDefault();
    const f = new FormData(form);
    say(err, '');
    working(form, true, 'Checking');
    try {
      const optionsJSON = await api.login(String(f.get('username')), String(f.get('password')));
      await enter(await api.loginPasskey(await withRetry(form, err, 'Use my passkey', () => startAuthentication({ optionsJSON }))));
    } catch (x) {
      say(err, explain(x));
    } finally {
      working(form, false);
    }
  } },
    h('label', null, 'Username', h('input', { name: 'username', required: true, autocomplete: 'username', autocapitalize: 'none', spellcheck: 'false' })),
    h('label', null, 'Password', h('input', { name: 'password', type: 'password', required: true, autocomplete: 'current-password' })),
    err, h('button', { class: 'btn primary', type: 'submit' }, 'Sign in with passkey'));
  const file = h('input', { type: 'file', accept: '.sqlite', class: 'sr', id: 'restore', onchange: async () => {
    const b = file.files?.[0];
    if (!b) return;
    try {
      await api.importFile!(new Uint8Array(await b.arrayBuffer()));
      toast('Backup restored. Sign in to continue.');
    } catch (x) {
      say(err, explain(x));
    }
    file.value = '';
  } });
  return frame(h('h1', null, 'Sign in'), form, h('div', { class: 'gate-links' },
    h('button', { class: 'link', onclick: () => go('redeem') }, 'I have an invitation'),
    api.importFile ? h('span', null, file, h('label', { class: 'link', for: 'restore' }, 'Restore a backup')) : null,
    h('button', { class: 'link', 'data-testid': 'root-link', onclick: () => go('root') }, 'Break-glass access')));
}

export function rootScreen(api: Backend, enter: (m: Me) => Promise<void>, go: (r: string) => void) {
  const err = problem();
  const form = h('form', { class: 'form', onsubmit: async (e: Event) => {
    e.preventDefault();
    const k = String(new FormData(form).get('key'));
    say(err, '');
    working(form, true, 'Checking');
    try {
      const me = await api.loginRoot(k);
      rememberKey(await unlockRoot(k, trust));
      await enter(me);
    } catch (x) {
      say(err, explain(x));
    } finally {
      working(form, false);
    }
  } },
    h('label', null, 'Break-glass key', h('input', { name: 'key', type: 'password', required: true, autocomplete: 'off', autocapitalize: 'characters', spellcheck: 'false' })),
    err, h('button', { class: 'btn primary', type: 'submit' }, 'Sign in as root'));
  return frame(h('h1', null, 'Break-glass access'), h('p', null, 'For the owner of this site. Dashes and capitals do not matter.'), form, h('div', { class: 'gate-links' }, h('button', { class: 'link', onclick: () => go('signin') }, 'Back to sign in')));
}

export function redeemScreen(api: Backend, token: string, enter: (m: Me) => Promise<void>, go: (r: string) => void) {
  const err = problem();
  const status = h('p', null);
  const useLink = (t: string) => (t.includes('/redeem/') ? t.split('/redeem/')[1]! : t).trim();
  const form = h('form', { class: 'form', onsubmit: async (e: Event) => {
    e.preventDefault();
    const f = new FormData(form);
    const username = String(f.get('username')).trim();
    const password = String(f.get('password'));
    const bad = usernameProblem(username) ?? passwordProblem(password, username) ?? (password !== f.get('again') ? 'The two passwords are different.' : null);
    if (bad) return say(err, bad);
    say(err, '');
    working(form, true, 'Checking your invitation');
    try {
      const optionsJSON = await api.redeem({ token: token || useLink(String(f.get('link'))), code: String(f.get('code')), username, password });
      await enter(await api.redeemPasskey(await withRetry(form, err, 'Create my passkey', () => startRegistration({ optionsJSON }))));
    } catch (x) {
      say(err, explain(x));
    } finally {
      working(form, false);
    }
  } },
    token ? null : h('label', null, 'Invitation link', h('input', { name: 'link', required: true, autocomplete: 'off' })),
    h('label', null, 'Invitation code', h('input', { name: 'code', required: true, autocomplete: 'one-time-code', autocapitalize: 'characters', spellcheck: 'false', placeholder: 'ABCD-2345' })),
    h('label', null, 'Choose a username', h('input', { name: 'username', required: true, autocomplete: 'username', autocapitalize: 'none', spellcheck: 'false' })),
    h('label', null, 'Choose a password', h('input', { name: 'password', type: 'password', required: true, autocomplete: 'new-password', minlength: 12 }), h('small', null, 'At least 12 characters.')),
    h('label', null, 'Type it again', h('input', { name: 'again', type: 'password', required: true, autocomplete: 'new-password' })),
    err, h('p', { class: 'fine' }, 'Next, your device asks you to save a passkey. You need both to sign in.'),
    h('button', { class: 'btn primary', type: 'submit' }, 'Create account and passkey'));
  if (token) void api.checkInvite(token).then((i) => (status.textContent = `Your invitation is good until ${new Date(i.expiresAt).toLocaleDateString()}.`), (x) => {
    say(err, explain(x));
    status.textContent = '';
  });
  return frame(h('h1', null, 'Join Poker Dojo'), status, form, h('div', { class: 'gate-links' }, h('button', { class: 'link', onclick: () => go('signin') }, 'I already have an account')));
}
