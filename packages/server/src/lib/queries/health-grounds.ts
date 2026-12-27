import { prisma } from '@sharpit/db/client';
import type { PutHealthGroundsInput } from '@sharpit/server/lib/validators/health-ground';

export function getHealthGrounds(athleteId: string) {
  return prisma.healthGround.findMany({ where: { athleteId }, orderBy: { createdAt: 'asc' } });
}

/**
 * Replaces the declared set in one transaction, so a failed write never leaves half of it. A
 * condition left as it was keeps its date: only one the athlete answers for again
 * (`renewed`, or a new answer) lets go of what a session said of it (ADR-243).
 */
export async function replaceHealthGrounds(athleteId: string, input: PutHealthGroundsInput) {
  const known = new Map((await getHealthGrounds(athleteId)).map((ground) => [ground.key, ground]));
  await prisma.$transaction([
    prisma.healthGround.deleteMany({ where: { athleteId } }),
    prisma.healthGround.createMany({
      data: input.grounds.map(({ renewed, ...ground }) => {
        const before = known.get(ground.key);
        const isSame =
          before?.stage === ground.stage && (before.details ?? null) === (ground.details ?? null);
        return {
          athleteId,
          ...ground,
          ...(before && isSame && !renewed ? { createdAt: before.createdAt } : {}),
        };
      }),
    }),
  ]);
  return getHealthGrounds(athleteId);
}

const CHECKINS_READ = 40;

/** What was said of the declared conditions after the last sessions, the latest first. */
export function getHealthCheckins(athleteId: string) {
  return prisma.healthGroundCheckin.findMany({
    where: { athleteId },
    orderBy: { updatedAt: 'desc' },
    take: CHECKINS_READ,
    select: { groundKey: true, activityId: true, answer: true, updatedAt: true },
  });
}

export function saveHealthCheckin(
  athleteId: string,
  said: { activityId: string; groundKey: string; answer: string },
) {
  const { activityId, groundKey, answer } = said;
  return prisma.healthGroundCheckin.upsert({
    where: { athleteId_activityId_groundKey: { athleteId, activityId, groundKey } },
    create: { athleteId, activityId, groundKey, answer },
    update: { answer },
  });
}
