import { prisma } from '@sharpit/db/client';

/** Runs `work` alone for `key` across every instance: the lock ends with its transaction. */
export function withDayLock<T>(key: string, work: () => Promise<T>): Promise<T> {
  return prisma.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${key}))`;
    return work();
  });
}
