import { locale } from '../i18n';
import type { App } from '../app/app';
import trust from '../config/root-trust.json';
import { unlockRoot } from '../auth/crypto';
import { createInvite, type InviteRole, type NewInvite, type Signer, unlockAdmin } from '../auth/invites';
import type { Invite } from '../db/schema';
import { choice, confirmSheet, h, toast } from './dom';

/** Held in memory only, and not extractable. Reloading the page forgets it. */
let signer: Signer | null = null;
export const forgetKey = () => {
  signer = null;
};
export const rememberKey = (s: Signer | null) => {
  signer = s;
};
export const rootSigner = async (breakGlass: string): Promise<Signer | null> => {
  const key = await unlockRoot(breakGlass, trust);
  return key && { key, chain: [] };
};

export const inviteLink = (token: string) => `${location.origin}${location.pathname}#/redeem/${token}`;

export function invitesScreen(app: App) {
  const root = h('main', { class: 'page' });
  const root_ = app.me.role === 'root';
  let role: InviteRole = 'player';
  const list = h('div');
  const made = h('div');

  const refresh = async () => {
    const all = await app.api.invites();
    list.replaceChildren(h('h2', null, 'Invitations made here'), all.length ? h('ul', { class: 'invites' }, all.map(row)) : h('p', null, 'None yet.'),
      app.api.kind === 'local' ? h('p', { class: 'fine' }, 'This site has no server, so it cannot see when someone on another device joins. To cancel an invitation everywhere, add its ID to public/revoked.json in the repository.') : '');
  };
  const row = (i: Invite) => {
    const state = i.revokedAt ? 'Cancelled' : i.redeemedAt ? `Used by ${i.redeemedBy}` : i.expiresAt < Date.now() ? 'Expired' : `Open until ${new Date(i.expiresAt).toLocaleDateString(locale())}`;
    return h('li', null, h('div', null, h('strong', null, i.note || 'No name'), h('p', null, `${i.role === 'admin' ? 'Admin' : 'Player'}. ${state}`), h('p', { class: 'fine code-id' }, `ID ${i.id}`)),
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
    made.replaceChildren(h('section', { class: 'ticket', 'data-testid': 'ticket' }, h('h2', null, `${i.role === 'admin' ? 'Admin invitation' : 'Invitation'}${note ? ` for ${note}` : ' ready'}`),
      h('p', null, 'Send the link and the code separately. The code is shown only once.'),
      i.role === 'admin' ? h('p', null, 'They can invite others, admins included. Someone who already has an account can open the link while signed in to upgrade it.') : null,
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
      if (!signer) {
        const secret = String(f.get('key') ?? '');
        if (root_) signer = await rootSigner(secret);
        else {
          const k = await app.api.adminKey();
          if (!k) return toast('This account has no signing key. Ask for a new admin invitation.');
          signer = await unlockAdmin(k, secret);
        }
        if (!signer) return toast(root_ ? 'That break-glass key is not right.' : 'That password is wrong.');
      }
      const who = String(f.get('note') ?? '').trim().slice(0, 80);
      const i = await createInvite(signer, Number(f.get('days')), role);
      await app.api.addInvite(i, who);
      form.reset();
      drawForm();
      showNew(i, who);
      void refresh();
    } finally {
      btn.disabled = false;
    }
  } });
  const notes = { player: 'Players can play, and nothing else.', admin: 'Admins can also invite people, other admins included.' };
  const note = h('p', { class: 'fine' }, notes.player);
  const drawForm = () => form.replaceChildren(
    h('label', null, 'Who is it for?', h('input', { name: 'note', maxlength: 80, placeholder: 'Only you see this', autocomplete: 'off' })),
    h('label', null, 'Works for', h('select', { name: 'days' }, [[1, '1 day'], [7, '7 days'], [30, '30 days']].map(([v, t]) => h('option', { value: String(v), selected: v === 7 }, t)))),
    choice('They join as', [{ value: 'player' as const, label: 'Player' }, { value: 'admin' as const, label: 'Admin' }], role, (v) => {
      role = v;
      note.textContent = notes[v];
    }), note,
    ...(signer ? [] : [h('label', null, root_ ? 'Break-glass key' : 'Your password', h('input', { name: 'key', type: 'password', required: true, autocomplete: root_ ? 'off' : 'current-password' }), h('small', null, 'Needed once each time you open the app, to sign invitations.'))]),
    h('button', { class: 'btn primary', type: 'submit', 'data-testid': 'make-invite' }, 'Make invitation'));
  drawForm();
  root.append(h('h1', null, 'Invitations'), h('p', null, 'Each invitation is a link and a code. The person picks a username and password, then adds a passkey.'), form, made, list);
  void refresh();
  return root;
}
