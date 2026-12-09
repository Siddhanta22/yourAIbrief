import { getServerSession } from 'next-auth';
import { authOptions } from './authOptions';
import { prisma } from './prisma';

// The reader signed in on this device, by id: their email may have changed
// since they signed in, so it isn't used to find them.
export async function signedInReader() {
  const session = await getServerSession(authOptions);
  const id = (session?.user as { id?: string } | undefined)?.id;
  if (!id) return null;
  return prisma.user.findUnique({ where: { id }, include: { userInterests: true } });
}

export type SignedInReader = NonNullable<Awaited<ReturnType<typeof signedInReader>>>;
