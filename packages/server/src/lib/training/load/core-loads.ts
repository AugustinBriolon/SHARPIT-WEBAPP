import { prisma } from '@sharpit/db/client';

/** Each session's load as the Core scored it, by the id its source gave it. */
export async function loadCoreLoads(
  athleteId: string,
  days: string[],
): Promise<Map<string, number>> {
  const [sessions, features] = await Promise.all([
    prisma.observation.findMany({
      where: { athleteId, type: 'SESSION', trainingDayId: { in: days } },
      select: { id: true, externalId: true },
    }),
    prisma.featureSet.findMany({
      where: { athleteId, category: 'SESSION', status: 'COMPUTED', trainingDayId: { in: days } },
      orderBy: { version: 'asc' },
      select: { sessionObsId: true, data: true },
    }),
  ]);
  const externalIds = new Map(sessions.map((session) => [session.id, session.externalId]));
  const loads = new Map<string, number>();
  for (const { sessionObsId, data } of features) {
    const externalId = sessionObsId ? externalIds.get(sessionObsId) : null;
    const score = (data as { tssScore?: unknown } | null)?.tssScore;
    if (externalId && typeof score === 'number' && Number.isFinite(score)) {
      loads.set(externalId, score);
    }
  }
  return loads;
}
