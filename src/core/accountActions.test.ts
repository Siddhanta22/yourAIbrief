import { describe, it, expect } from 'vitest';
import { AccountActions, type AccountMail, type AccountStore } from './accountActions';
import { SignInCodes, type CodeStore } from './signInCode';
import { Limiter, memoryStore } from './rateLimit';

function memoryCodes(): CodeStore {
  const rows = new Map<string, { identifier: string; expires: Date }>();
  return {
    async replace(identifier, hash, expires) {
      for (const [k, r] of rows) if (r.identifier === identifier) rows.delete(k);
      rows.set(hash, { identifier, expires });
    },
    async take(hash) {
      const r = rows.get(hash) ?? null;
      rows.delete(hash);
      return r;
    },
    async clear(identifier) {
      for (const [k, r] of rows) if (r.identifier === identifier) rows.delete(k);
    },
  };
}

const IP = '198.51.100.4';

function setup() {
  const users = new Map([
    ['u1', { id: 'u1', email: 'sam@old.test', name: 'Sam' }],
    ['u2', { id: 'u2', email: 'taken@new.test', name: null }],
  ]);
  const store: AccountStore = {
    async emailTaken(email) {
      return [...users.values()].some((u) => u.email === email);
    },
    // Like the database's unique address: refuses one another reader has.
    async setEmail(id, email) {
      if ([...users.values()].some((u) => u.email === email)) return false;
      users.get(id)!.email = email;
      return true;
    },
    async remove(id) {
      users.delete(id);
    },
  };
  // Every email we send, with the code pulled out of it.
  const sent: { to: string; kind: string; code?: string; detail?: string }[] = [];
  const mail: AccountMail = {
    async sendCode(to, code, kind) {
      sent.push({ to, kind, code });
      return true;
    },
    async sendEmailChanged(oldEmail, newEmail) {
      sent.push({ to: oldEmail, kind: 'changed', detail: newEmail });
      return true;
    },
  };
  const actions = new AccountActions(store, new SignInCodes(memoryCodes(), new Limiter(memoryStore())), mail);
  const codeTo = (to: string) => [...sent].reverse().find((m) => m.to === to && m.code)!.code!;
  return { users, sent, actions, codeTo, store, sam: () => users.get('u1')! };
}

describe('changing email', () => {
  it('needs a code from the current address, then one from the new address, then tells the old address', async () => {
    const { actions, codeTo, sent, sam } = setup();
    expect(await actions.startEmailChange(sam(), 'Sam@New.test')).toBe('sent');
    expect(sent.at(-1)).toMatchObject({ to: 'sam@old.test', kind: 'confirm-email-change' });

    expect(await actions.confirmCurrentEmail(sam(), 'sam@new.test', codeTo('sam@old.test'), IP)).toBe('sent');
    expect(sent.at(-1)).toMatchObject({ to: 'sam@new.test', kind: 'new-email' });
    expect(sam().email).toBe('sam@old.test'); // not yet

    expect(await actions.confirmNewEmail(sam(), 'sam@new.test', codeTo('sam@new.test'), IP)).toBe('changed');
    expect(sam().email).toBe('sam@new.test');
    expect(sent.at(-1)).toEqual({ to: 'sam@old.test', kind: 'changed', detail: 'sam@new.test' });
  });

  it('never moves the brief on the new address’s code alone', async () => {
    const { actions, sam } = setup();
    await actions.startEmailChange(sam(), 'sam@new.test');
    // No code was ever sent to the new address, so nothing can match.
    expect(await actions.confirmNewEmail(sam(), 'sam@new.test', '000000', IP)).toBe('wrong');
    expect(sam().email).toBe('sam@old.test');
  });

  it('refuses a wrong code from the current address and sends nothing to the new one', async () => {
    const { actions, sent, sam, codeTo } = setup();
    await actions.startEmailChange(sam(), 'sam@new.test');
    const right = codeTo('sam@old.test');
    const wrong = right === '111111' ? '222222' : '111111';
    expect(await actions.confirmCurrentEmail(sam(), 'sam@new.test', wrong, IP)).toBe('wrong');
    expect(sent.some((m) => m.to === 'sam@new.test')).toBe(false);
  });

  it('won’t swap in a different new address between the two codes', async () => {
    const { actions, codeTo, sam } = setup();
    await actions.startEmailChange(sam(), 'sam@new.test');
    await actions.confirmCurrentEmail(sam(), 'sam@new.test', codeTo('sam@old.test'), IP);
    expect(await actions.confirmNewEmail(sam(), 'attacker@evil.test', codeTo('sam@new.test'), IP)).toBe('wrong');
    expect(sam().email).toBe('sam@old.test');
  });

  it('turns away an address that already gets the brief, the same address, and a non-address', async () => {
    const { actions, sent, sam } = setup();
    expect(await actions.startEmailChange(sam(), 'taken@new.test')).toBe('taken');
    expect(await actions.startEmailChange(sam(), 'SAM@old.test')).toBe('same');
    expect(await actions.startEmailChange(sam(), 'not an email')).toBe('invalid');
    expect(sent).toEqual([]);
  });

  it('checks again at the end, in case the address was taken in between', async () => {
    const { actions, codeTo, users, sam } = setup();
    await actions.startEmailChange(sam(), 'late@new.test');
    await actions.confirmCurrentEmail(sam(), 'late@new.test', codeTo('sam@old.test'), IP);
    users.set('u3', { id: 'u3', email: 'late@new.test', name: null });
    expect(await actions.confirmNewEmail(sam(), 'late@new.test', codeTo('late@new.test'), IP)).toBe('taken');
    expect(sam().email).toBe('sam@old.test');
  });

  it('says taken, and tells nobody, when the address is claimed at the very moment of the move', async () => {
    const { actions, codeTo, users, sent, sam, store } = setup();
    await actions.startEmailChange(sam(), 'late@new.test');
    await actions.confirmCurrentEmail(sam(), 'late@new.test', codeTo('sam@old.test'), IP);
    store.emailTaken = async () => false; // the last check passes…
    users.set('u3', { id: 'u3', email: 'late@new.test', name: null }); // …and then someone takes it
    expect(await actions.confirmNewEmail(sam(), 'late@new.test', codeTo('late@new.test'), IP)).toBe('taken');
    expect(sam().email).toBe('sam@old.test');
    expect(sent.some((m) => m.kind === 'changed')).toBe(false);
  });
});

describe('deleting the account', () => {
  it('deletes only with the code sent to the reader’s own address', async () => {
    const { actions, codeTo, users, sent, sam } = setup();
    expect(await actions.startDelete(sam())).toBe('sent');
    expect(sent.at(-1)).toMatchObject({ to: 'sam@old.test', kind: 'delete' });
    const right = codeTo('sam@old.test');
    expect(await actions.confirmDelete(sam(), right === '111111' ? '222222' : '111111', IP)).toBe('wrong');
    expect(users.has('u1')).toBe(true);
    await actions.startDelete(sam());
    expect(await actions.confirmDelete(sam(), codeTo('sam@old.test'), IP)).toBe('deleted');
    expect(users.has('u1')).toBe(false);
  });

  it('won’t accept a code that was sent for an email change', async () => {
    const { actions, codeTo, users, sam } = setup();
    await actions.startEmailChange(sam(), 'sam@new.test');
    expect(await actions.confirmDelete(sam(), codeTo('sam@old.test'), IP)).toBe('wrong');
    expect(users.has('u1')).toBe(true);
  });
});
