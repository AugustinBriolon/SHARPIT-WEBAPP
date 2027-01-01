import type { AthleteSnapshot } from '@sharpit/app/athlete-state/snapshot';
import { prisma } from '@sharpit/db/client';

export async function getLatestAthleteSnapshot(params: {
  athleteId: string;
  trainingDayId: string;
}): Promise<AthleteSnapshot | null> {
  const row = await prisma.athleteSnapshotRecord.findUnique({
    where: {
      athleteId_trainingDayId: {
        athleteId: params.athleteId,
        trainingDayId: params.trainingDayId,
      },
    },
  });

  if (!row) {
    return null;
  }
  return row.payload as unknown as AthleteSnapshot;
}

/** The days' snapshots as they were kept; a day never read has none. */
export async function getAthleteSnapshotsInSpan(
  athleteId: string,
  from: string,
  to: string,
): Promise<AthleteSnapshot[]> {
  const rows = await prisma.athleteSnapshotRecord.findMany({
    where: { athleteId, trainingDayId: { gte: from, lte: to } },
    select: { payload: true },
  });
  return rows.map((row) => row.payload as unknown as AthleteSnapshot);
}

/** One figure a day over a span, read by the database: the payloads weigh a hundred times more. */
export async function getDayScores(
  athleteId: string,
  since: string | null,
): Promise<Array<{ date: string; readiness: number | null; strain: number | null }>> {
  return prisma.$queryRaw`
    SELECT "trainingDayId" AS "date",
      (payload->>'readiness')::float8 AS "readiness",
      (payload->'dailyStrain'->>'strainScore')::float8 AS "strain"
    FROM "AthleteSnapshotRecord"
    WHERE "athleteId" = ${athleteId} AND "trainingDayId" >= ${since ?? ''}
    ORDER BY "trainingDayId"`;
}

export async function saveAthleteSnapshot(snapshot: AthleteSnapshot): Promise<AthleteSnapshot> {
  await prisma.athleteSnapshotRecord.upsert({
    where: {
      athleteId_trainingDayId: {
        athleteId: snapshot.athleteId,
        trainingDayId: snapshot.trainingDayId,
      },
    },
    create: {
      athleteId: snapshot.athleteId,
      trainingDayId: snapshot.trainingDayId,
      snapshotId: snapshot.snapshotId,
      payload: snapshot as object,
      generatedAt: new Date(snapshot.generatedAt),
    },
    update: {
      snapshotId: snapshot.snapshotId,
      payload: snapshot as object,
      generatedAt: new Date(snapshot.generatedAt),
    },
  });

  return snapshot;
}

export async function getSnapshotByFingerprint(
  athleteId: string,
  trainingDayId: string,
  snapshotId: string,
): Promise<AthleteSnapshot | null> {
  const row = await prisma.athleteSnapshotRecord.findUnique({
    where: {
      athleteId_trainingDayId: { athleteId, trainingDayId },
    },
  });
  if (!row || row.snapshotId !== snapshotId) {
    return null;
  }
  return row.payload as unknown as AthleteSnapshot;
}
