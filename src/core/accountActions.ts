import { z } from 'zod';
import { normalizeEmail, type Redeemed, type SignInCodes } from './signInCode';

// Changing a reader's email and deleting their account. Both need a code sent
// to the address they have now, even when they're signed in: a session left
// open on a shared computer shouldn't be enough to take over or erase a brief.
//
// Changing email: a code to the current address, then (only once that's
// entered) a code to the new one, then a note to the old address. Each code is
// tied to the reader and the new address it's for, so neither can be reused
// for anything else.

export interface AccountStore {
  emailTaken(email: string): Promise<boolean>;
  // False when another reader has the address by the time it's written.
  setEmail(userId: string, email: string): Promise<boolean>;
  remove(userId: string): Promise<void>;
}

export type CodeKind = 'confirm-email-change' | 'new-email' | 'delete';

export interface AccountMail {
  sendCode(to: string, code: string, kind: CodeKind): Promise<boolean>;
  sendEmailChanged(oldEmail: string, newEmail: string): Promise<boolean>;
}

export interface Reader {
  id: string;
  email: string;
}

export type StartResult = 'sent' | 'same' | 'taken' | 'invalid' | 'unsent';
export type ConfirmResult = Redeemed | 'sent' | 'changed' | 'taken' | 'deleted' | 'unsent';

const emailSchema = z.email().max(254);

const changeKey = (r: Reader, to: string) => `email-change:${r.id}:${to}`;
const newKey = (r: Reader, to: string) => `new-email:${r.id}:${to}`;
const deleteKey = (r: Reader) => `delete:${r.id}`;

export class AccountActions {
  constructor(
    private store: AccountStore,
    private codes: Pick<SignInCodes, 'issue' | 'redeem'>,
    private mail: AccountMail
  ) {}

  async startEmailChange(reader: Reader, newEmail: string): Promise<StartResult> {
    const to = normalizeEmail(newEmail);
    if (!emailSchema.safeParse(to).success) return 'invalid';
    if (to === normalizeEmail(reader.email)) return 'same';
    if (await this.store.emailTaken(to)) return 'taken';
    const code = await this.codes.issue(changeKey(reader, to));
    return (await this.mail.sendCode(reader.email, code, 'confirm-email-change')) ? 'sent' : 'unsent';
  }

  async confirmCurrentEmail(reader: Reader, newEmail: string, code: string, ip: string): Promise<ConfirmResult> {
    const to = normalizeEmail(newEmail);
    const result = await this.codes.redeem(changeKey(reader, to), code, ip);
    if (result !== 'ok') return result;
    if (await this.store.emailTaken(to)) return 'taken';
    const next = await this.codes.issue(newKey(reader, to));
    return (await this.mail.sendCode(to, next, 'new-email')) ? 'sent' : 'unsent';
  }

  async confirmNewEmail(reader: Reader, newEmail: string, code: string, ip: string): Promise<ConfirmResult> {
    const to = normalizeEmail(newEmail);
    const result = await this.codes.redeem(newKey(reader, to), code, ip);
    if (result !== 'ok') return result;
    if (await this.store.emailTaken(to)) return 'taken';
    const old = reader.email;
    if (!(await this.store.setEmail(reader.id, to))) return 'taken';
    await this.mail.sendEmailChanged(old, to);
    return 'changed';
  }

  async startDelete(reader: Reader): Promise<StartResult> {
    const code = await this.codes.issue(deleteKey(reader));
    return (await this.mail.sendCode(reader.email, code, 'delete')) ? 'sent' : 'unsent';
  }

  async confirmDelete(reader: Reader, code: string, ip: string): Promise<ConfirmResult> {
    const result = await this.codes.redeem(deleteKey(reader), code, ip);
    if (result !== 'ok') return result;
    await this.store.remove(reader.id);
    return 'deleted';
  }
}
