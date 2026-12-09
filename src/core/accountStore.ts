import { prisma } from './prisma';
import { AccountActions, type AccountStore } from './accountActions';
import { SimpleEmailService } from './simple-email';
import { signInCodes } from './verificationToken';

const prismaAccounts: AccountStore = {
  async emailTaken(email) {
    return !!(await prisma.user.findFirst({ where: { email: { equals: email, mode: 'insensitive' } }, select: { id: true } }));
  },
  // The send log moves with the reader, so deleting the account later finds it all.
  async setEmail(userId, email) {
    const user = await prisma.user.findUnique({ where: { id: userId }, select: { email: true } });
    if (!user) return false;
    try {
      await prisma.$transaction([
        prisma.user.update({ where: { id: userId }, data: { email, emailVerified: new Date() } }),
        prisma.emailLog.updateMany({ where: { to: { equals: user.email, mode: 'insensitive' } }, data: { to: email } }),
      ]);
      return true;
    } catch (error) {
      if ((error as { code?: string }).code === 'P2002') return false; // someone took the address just now
      throw error;
    }
  },
  // Everything about the reader goes: the account and, through the schema's
  // cascades, their settings, issues, reads, votes and clicks; plus the send
  // log rows addressed to them, which aren't linked to the account.
  async remove(userId) {
    const user = await prisma.user.findUnique({ where: { id: userId }, select: { email: true } });
    if (!user) return;
    await prisma.$transaction([
      prisma.emailLog.deleteMany({ where: { to: { equals: user.email, mode: 'insensitive' } } }),
      prisma.verificationToken.deleteMany({
        where: {
          OR: [
            { identifier: user.email },
            // Codes still waiting for an email change or this deletion.
            { identifier: `delete:${userId}` },
            ...['email-change', 'new-email'].map((kind) => ({ identifier: { startsWith: `${kind}:${userId}:` } })),
          ],
        },
      }),
      prisma.user.delete({ where: { id: userId } }),
    ]);
  },
};

export function accountActions(): AccountActions {
  const email = new SimpleEmailService();
  return new AccountActions(prismaAccounts, signInCodes(), {
    sendCode: (to, code, kind) => email.sendAccountCode(to, code, kind),
    sendEmailChanged: (oldEmail, newEmail) => email.sendEmailChanged(oldEmail, newEmail),
  });
}
