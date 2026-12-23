import type { App } from '../app/app';
import trust from '../config/root-trust.json';
import { unlockRoot } from '../auth/crypto';
import { createInvite, type NewInvite } from '../auth/invites';
import type { Invite } from '../db/schema';
import { confirmSheet, h, toast } from './dom';

/** Held in memory only, and not extractable. Reloading the page forgets it. */
let key: CryptoKey | null = null;
export const forgetKey = () => {
  key = null;
};
export const rememberKey = (k: CryptoKey | null) => {
  key = k;
};

export const inviteLink = (token: string) => `${location.origin}${location.pathname}#/redeem/${token}`;

export function invitesScreen(app: App) {
  const root = h('main', { class: 'page' });
  const list = h('div');
  const made = h('div');

  const refresh = async () => {
    const all = await app.api.invites();
    list.replaceChildren(h('h2', null, 'Invitations made here'), all.length ? h('ul', { class: 'invites' }, all.map(row)) : h('p', null, 'None yet.'),
      app.api.kind === 'local' ? h('p', { class: 'fine' }, 'This site has no server, so it cannot see when someone on another device joins. To cancel an invitation everywhere, add its ID to public/revoked.json in the repository.') : '');
  };
  const row = (i: Invite) => {
    const state = i.revokedAt ? 'Cancelled' : i.redeemedAt ? `Used by ${i.redeemedBy}` : i.expiresAt < Date.now() ? 'Expired' : `Open until ${new Date(i.expiresAt).toLocaleDateString()}`;
    return h('li', null, h('div', null, h('strong', null, i.note || 'No name'), h('p', null, state), h('p', { class: 'fine code-id' }, `ID ${i.id}`)),
      !i.revokedAt && (i.redeemedAt || i.expiresAt > Date.now()) ? h('button', { class: 'btn', onclick: async () => {
        if (!(await confirmSheet('Cancel this invitation?', app.api.kind === 'local' ? 'It stops working on this device. To cancel it on every device, also add its ID to revoked.json.' : 'The link stops working, and an account made with it can no longer sign in.', 'Cancel invitation', 'Keep it'))) return;
        await app.api.revokeInvite(i.id);
        void refresh();
      } }, 'Cancel') : null);
  };

  const showNew = (i: NewInvite, note: string) => {
    const link = inviteLink(i.token);
    const text = `You're invited to Poker Dojo. Open this link and enter the code I send you separately:\n${link}`;
    const copy = (t: string, what: string) => void navigator.clipboard.writeText(t).then(() => toast(`${what} copied`), () => toast('Copying is blocked here. Select the text instead.'));
    made.replaceChildren(h('section', { class: 'ticket', 'data-testid': 'ticket' }, h('h2', null, note ? `Invitation for ${note}` : 'Invitation ready'),
      h('p', null, 'Send the link and the code separately. The code is shown only once.'),
      h('label', null, 'Link', h('input', { readonly: true, value: link, 'data-testid': 'invite-link', onfocus: (e: Event) => (e.target as HTMLInputElement).select() })),
      h('div', { class: 'row' }, h('button', { class: 'btn', onclick: () => copy(link, 'Link') }, 'Copy link'), 'share' in navigator ? h('button', { class: 'btn', onclick: () => void navigator.share({ text }).catch(() => {}) }, 'Share') : null),
      h('p', { class: 'code', 'data-testid': 'invite-code' }, i.code), h('div', { class: 'row' }, h('button', { class: 'btn', onclick: () => copy(i.code, 'Code') }, 'Copy code'))));
    made.scrollIntoView({ block: 'start', behavior: 'smooth' });
  };

  const form = h('form', { class: 'form', onsubmit: async (e: Event) => {
    e.preventDefault();
    const f = new FormData(form);
    const btn = form.querySelector('button')!;
    btn.disabled = true;
    try {
      if (!key) {
        key = await unlockRoot(String(f.get('key') ?? ''), trust);
        if (!key) return toast('That break-glass key is not right.');
      }
      const note = String(f.get('note') ?? '').trim().slice(0, 80);
      const i = await createInvite(key, Number(f.get('days')));
      await app.api.addInvite(i, note);
      form.reset();
      drawForm();
      showNew(i, note);
      void refresh();
    } finally {
      btn.disabled = false;
    }
  } });
  const drawForm = () => form.replaceChildren(
    h('label', null, 'Who is it for?', h('input', { name: 'note', maxlength: 80, placeholder: 'Only you see this', autocomplete: 'off' })),
    h('label', null, 'Works for', h('select', { name: 'days' }, [[1, '1 day'], [7, '7 days'], [30, '30 days']].map(([v, t]) => h('option', { value: String(v), selected: v === 7 }, t)))),
    ...(key ? [] : [h('label', null, 'Break-glass key', h('input', { name: 'key', type: 'password', required: true, autocomplete: 'off' }), h('small', null, 'Needed once each time you open the app, to sign invitations.'))]),
    h('button', { class: 'btn primary', type: 'submit', 'data-testid': 'make-invite' }, 'Make invitation'));
  drawForm();
  root.append(h('h1', null, 'Invitations'), h('p', null, 'Each invitation is a link and a code. The person chooses a username and password, then adds a passkey.'), form, made, list);
  void refresh();
  return root;
}
