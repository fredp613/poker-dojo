import { browserSupportsWebAuthn, startAuthentication, startRegistration } from '@simplewebauthn/browser';
import { type Backend, type Me, UserError } from '../app/backend';
import { claimAdminKey, unlockAdmin } from '../auth/invites';
import { MIN_PASSWORD, passwordProblem, usernameProblem } from '../auth/rules';
import trust from '../config/root-trust.json';
import { LANGS, language, locale, setLanguage } from '../i18n';
import { h, toast } from './dom';
import { rememberKey, rootSigner } from './invites';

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
async function withRetry<T>(form: HTMLFormElement, err: HTMLElement, label: string, refused: string, ask: () => Promise<T>): Promise<T> {
  try {
    return await ask();
  } catch (e) {
    if ((e as Error)?.name !== 'NotAllowedError') throw e;
  }
  say(err, refused);
  return new Promise((ok, no) => {
    const b = h('button', { class: 'btn primary', type: 'button', 'data-testid': 'passkey-retry', onclick: () => {
      say(err, '');
      ask().then((x) => (b.remove(), ok(x)), (e) => {
        if ((e as Error)?.name === 'NotAllowedError') return say(err, refused);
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

/** A labelled box with room for its own error message. */
function field(id: string, label: string, control: HTMLElement, help = '') {
  const input = control instanceof HTMLInputElement ? control : control.querySelector('input')!;
  input.id = id;
  input.setAttribute('aria-describedby', `${id}-problem`);
  return h('div', { class: 'field' }, h('label', { for: id }, label), control, help ? h('small', null, help) : null, h('p', { class: 'problem', role: 'alert', id: `${id}-problem`, hidden: true }));
}

/** Password box with a button to see what was typed. */
function secret(autocomplete: string, name = 'password') {
  const input = h('input', { name, type: 'password', autocomplete, autocapitalize: 'none', autocorrect: 'off', spellcheck: 'false' });
  const b = h('button', { type: 'button', class: 'reveal', 'aria-pressed': 'false', onclick: () => {
    const show = input.type === 'password';
    input.type = show ? 'text' : 'password';
    b.textContent = show ? 'Hide' : 'Show';
    b.setAttribute('aria-pressed', String(show));
  } }, 'Show');
  return h('div', { class: 'secret' }, input, b);
}

/** After an admin invitation: lock its signing key with the person's own password and keep it ready. */
async function becomeAdmin(api: Backend, token: string, code: string, password: string) {
  const k = await claimAdminKey(token, trust, code, password);
  if (!k) return;
  await api.saveAdminKey(k);
  rememberKey(await unlockAdmin(k, password));
}

/** Before signing in there are no settings yet, so the choice sits on the page. */
function languages() {
  const box = h('div', { class: 'gate-lang', role: 'group', 'aria-label': 'Language' });
  const paint = () => box.replaceChildren(...LANGS.map((l) => h('button', { type: 'button', class: 'link', lang: l.id, translate: 'no', 'data-testid': `lang-${l.id}`, 'aria-pressed': String(l.id === language()), onclick: () => void setLanguage(l.id).then(paint) }, l.name)));
  paint();
  return box;
}

const frame = (...kids: (Node | null)[]) => h('main', { class: 'gate' },
  h('div', { class: 'gate-art', 'aria-hidden': 'true' }, [51, 46, 41, 36, 34].map((c, i) => h('i', { style: { '--i': i, 'background-position': `${((c % 13) / 12) * 100}% ${(Math.floor(c / 13) / 4) * 100}%` } }))),
  h('div', { class: 'gate-panel' }, h('p', { class: 'wordmark' }, 'Poker Dojo'), kids, languages()));


export function signInScreen(api: Backend, enter: (m: Me) => Promise<void>, go: (r: string) => void) {
  const err = problem();
  const pw = secret('current-password');
  pw.querySelector('input')!.id = 'pw';
  const form = h('form', { class: 'form', onsubmit: async (e: Event) => {
    e.preventDefault();
    const f = new FormData(form);
    say(err, '');
    working(form, true, 'Checking');
    try {
      const optionsJSON = await api.login(String(f.get('username')).trim(), String(f.get('password')));
      const me = await api.loginPasskey(await withRetry(form, err, 'Use my passkey', 'Your password is right. The passkey step was closed or did not open. Tap below to finish.', () => startAuthentication({ optionsJSON })));
      if (me.role === 'admin') {
        const k = await api.adminKey();
        if (k) rememberKey(await unlockAdmin(k, String(f.get('password'))));
      }
      await enter(me);
    } catch (x) {
      say(err, explain(x));
    } finally {
      working(form, false);
    }
  } },
    h('label', null, 'Username', h('input', { name: 'username', required: true, autocomplete: 'username', autocapitalize: 'none', spellcheck: 'false' })),
    h('div', { class: 'field' }, h('label', { for: 'pw' }, 'Password'), pw),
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
      rememberKey(await rootSigner(k));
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
  if (!browserSupportsWebAuthn()) return frame(h('h1', null, 'Open this in your browser'), h('p', null, 'This window cannot save passkeys, which you need to join. It is probably open inside another app. Copy the link and open it in Safari or Chrome.'),
    h('button', { class: 'btn primary', onclick: () => void navigator.clipboard.writeText(location.href).then(() => toast('Link copied')) }, 'Copy link'));
  const useLink = (t: string) => (t.includes('/redeem/') ? t.split('/redeem/')[1]! : t).trim();
  const form = h('form', { class: 'form', novalidate: true, onsubmit: async (e: Event) => {
    e.preventDefault();
    const f = new FormData(form);
    const username = String(f.get('username')).trim();
    const password = String(f.get('password'));
    // Say what is wrong right under the box it is about, and put the cursor there.
    const wrong = { code: String(f.get('code')).trim() ? null : 'Enter the code that came with your link.', username: usernameProblem(username), password: passwordProblem(password) };
    for (const [k, m] of Object.entries(wrong)) {
      say(form.querySelector<HTMLElement>(`#${k}-problem`)!, m ?? '');
      form.elements.namedItem(k) instanceof HTMLInputElement && (form.elements.namedItem(k) as HTMLInputElement).setAttribute('aria-invalid', String(!!m));
    }
    const first = Object.entries(wrong).find(([, m]) => m)?.[0];
    if (first) return (form.elements.namedItem(first) as HTMLInputElement).focus();
    say(err, '');
    working(form, true, 'Checking your invitation');
    try {
      const t = token || useLink(String(f.get('link')));
      const code = String(f.get('code'));
      const optionsJSON = await api.redeem({ token: t, code, username, password });
      const me = await api.redeemPasskey(await withRetry(form, err, 'Create my passkey', 'Your password is fine, but your account is not created yet. The passkey step was closed or did not open. Tap below to finish.', () => startRegistration({ optionsJSON })));
      if (me.role === 'admin') await becomeAdmin(api, t, code, password);
      await enter(me);
    } catch (x) {
      say(err, explain(x));
    } finally {
      working(form, false);
    }
  } },
    token ? null : h('label', null, 'Invitation link', h('input', { name: 'link', required: true, autocomplete: 'off' })),
    field('code', 'Invitation code', h('input', { name: 'code', autocomplete: 'off', autocapitalize: 'characters', autocorrect: 'off', spellcheck: 'false', placeholder: 'ABCD-2345' })),
    field('username', 'Choose a username', h('input', { name: 'username', autocomplete: 'username', autocapitalize: 'none', autocorrect: 'off', spellcheck: 'false' })),
    field('password', 'Choose a password', secret('new-password'), `Any ${MIN_PASSWORD} characters or more.`),
    err, h('p', { class: 'fine' }, 'Next, your device asks you to save a passkey. You need both to sign in.'),
    h('button', { class: 'btn primary', type: 'submit' }, 'Create account and passkey'));
  if (token) void api.checkInvite(token).then((i) => (status.textContent = `Your ${i.role === 'admin' ? 'admin ' : ''}invitation is good until ${new Date(i.expiresAt).toLocaleDateString(locale())}.`), (x) => {
    say(err, explain(x));
    status.textContent = '';
  });
  return frame(h('h1', null, 'Join Poker Dojo'), status, form, h('div', { class: 'gate-links' }, h('button', { class: 'link', onclick: () => go('signin') }, 'I already have an account')));
}

/** An admin invitation opened by someone who already has an account here. */
export function upgradeScreen(api: Backend, me: Me, token: string, enter: (m: Me) => Promise<void>, go: (r: string) => void) {
  const err = problem();
  const form = h('form', { class: 'form', onsubmit: async (e: Event) => {
    e.preventDefault();
    const f = new FormData(form);
    const [code, password] = [String(f.get('code')), String(f.get('password'))];
    say(err, '');
    working(form, true, 'Checking');
    try {
      const now = await api.upgrade({ token, code, password });
      await becomeAdmin(api, token, code, password);
      await enter(now);
      toast('You are now an admin');
      go('invites');
    } catch (x) {
      say(err, explain(x));
    } finally {
      working(form, false);
    }
  } },
    field('code', 'Invitation code', h('input', { name: 'code', required: true, autocomplete: 'off', autocapitalize: 'characters', autocorrect: 'off', spellcheck: 'false', placeholder: 'ABCD-2345-EFGH' })),
    field('password', 'Your password', secret('current-password'), 'The one you sign in with.'),
    err, h('button', { class: 'btn primary', type: 'submit' }, 'Make me an admin'));
  void api.checkInvite(token).then((i) => {
    if (i.role !== 'admin') {
      say(err, 'This invitation is for a new player, and you already have an account.');
      form.querySelectorAll('.field, button').forEach((x) => x.remove());
    }
  }, (x) => say(err, explain(x)));
  return frame(h('h1', null, 'Become an admin'), h('p', null, `You are signed in as ${me.username}. Your games and rating stay as they are.`), form, h('div', { class: 'gate-links' }, h('button', { class: 'link', onclick: () => go('play') }, 'Back to the game')));
}
