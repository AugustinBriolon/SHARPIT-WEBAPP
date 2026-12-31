import { ActivityType, type Prisma } from '@prisma/client';
import { addHours, subHours } from 'date-fns';
import { prisma } from '@sharpit/db/client';
import { visibleActivityWhere } from '@sharpit/app/lib/query/activity-include';

/** Écart max sur l'heure de début (Garmin vs Strava / Apple Santé peuvent diverger légèrement). */
const TIME_TOLERANCE_MS = 12 * 60 * 1000;

/** Quand la durée manque des deux côtés, fenêtre plus serrée sur l'heure seule. */
const TIME_ONLY_TOLERANCE_MS = 6 * 60 * 1000;

/** Tolérance absolue sur la durée (secondes). */
const DURATION_TOLERANCE_SEC = 150;

/** Tolérance relative sur la durée. */
const DURATION_TOLERANCE_RATIO = 0.1;

/**
 * Tolérance absolue sur la distance (mètres). Couvre Garmin (temps en mouvement) vs
 * Apple Santé (durée totale) quand distance et allure restent quasi identiques.
 */
const DISTANCE_TOLERANCE_M = 150;

/** Tolérance relative sur la distance. */
const DISTANCE_TOLERANCE_RATIO = 0.03;

export interface ActivityFingerprint {
  type: ActivityType;
  date: Date;
  duration: number | null;
  /**
   * Autres durées à tenter (ex. elapsed Garmin à côté du moving). Une seule
   * paire close suffit pour matcher.
   */
  altDurations?: number[];
  /** Distance en mètres quand le sport en a une — filet quand les durées divergent. */
  distanceM?: number | null;
}

export interface MatchedActivity {
  id: string;
  type: ActivityType;
  date: Date;
  duration: number | null;
  garminId: string | null;
  stravaId: string | null;
  appleHealthId: string | null;
  source: string;
  rpe: number | null;
  feeling: string | null;
  /** Set on an absorbed multisport leg: its own Core observation must not come back. */
  mergedIntoId: string | null;
}

/**
 * True when Strava is the activity's only origin. Such an activity never reaches an AI
 * model (ADR-126); one a watch or the athlete also supplied does.
 */
export function isStravaOnly(source: string | null | undefined): boolean {
  return source === 'strava';
}

/**
 * Provenance tokens stored on `Activity.source`.
 * Legacy `both` = garmin+strava without Apple Health.
 * Composites use `+` (e.g. `strava+apple-health`, `garmin+strava+apple-health`).
 */
export function sourceIncludes(source: string | null | undefined, provider: string): boolean {
  if (!source) {
    return false;
  }
  if (provider === 'garmin' && (source === 'garmin' || source === 'both')) {
    return true;
  }
  if (provider === 'strava' && (source === 'strava' || source === 'both')) {
    return true;
  }
  if (source === provider) {
    return true;
  }
  return source.split('+').includes(provider);
}

/** Unified source when several platforms point at the same session. */
export function mergedSource(
  hasGarmin: boolean,
  hasStrava: boolean,
  hasAppleHealth = false,
  hasSharpitIos = false,
): string {
  const parts: string[] = [];
  if (hasGarmin) {
    parts.push('garmin');
  }
  if (hasStrava) {
    parts.push('strava');
  }
  if (hasAppleHealth) {
    parts.push('apple-health');
  }
  if (hasSharpitIos) {
    parts.push('sharpit-ios');
  }
  if (parts.length === 0) {
    return 'manual';
  }
  if (parts.length === 1) {
    return parts[0]!;
  }
  // Preserve the historical token for Garmin+Strava alone.
  if (hasGarmin && hasStrava && !hasAppleHealth && !hasSharpitIos) {
    return 'both';
  }
  return parts.join('+');
}

function positiveNumber(value: number | null | undefined): number | null {
  return typeof value === 'number' && Number.isFinite(value) && value > 0 ? value : null;
}

function uniquePositive(values: Array<number | null | undefined>): number[] {
  const out: number[] = [];
  for (const value of values) {
    const set = positiveNumber(value);
    if (set !== null && !out.includes(set)) {
      out.push(set);
    }
  }
  return out;
}

function durationsClose(a: number, b: number): boolean {
  const diff = Math.abs(a - b);
  if (diff <= DURATION_TOLERANCE_SEC) {
    return true;
  }
  return diff / Math.max(a, b, 1) <= DURATION_TOLERANCE_RATIO;
}

function distancesClose(a: number, b: number): boolean {
  const diff = Math.abs(a - b);
  if (diff <= DISTANCE_TOLERANCE_M) {
    return true;
  }
  return diff / Math.max(a, b, 1) <= DISTANCE_TOLERANCE_RATIO;
}

function fingerprintDurations(fp: ActivityFingerprint): number[] {
  return uniquePositive([fp.duration, ...(fp.altDurations ?? [])]);
}

function fingerprintDistance(fp: ActivityFingerprint): number | null {
  return positiveNumber(fp.distanceM);
}

/** True when any duration pair is within tolerance. */
function anyDurationMatch(a: ActivityFingerprint, b: ActivityFingerprint): boolean {
  const aDurs = fingerprintDurations(a);
  const bDurs = fingerprintDurations(b);
  for (const da of aDurs) {
    for (const db of bDurs) {
      if (durationsClose(da, db)) {
        return true;
      }
    }
  }
  return false;
}

/** Strength / gym sessions rarely have distance — never match on start time alone. */
function isDurationCriticalType(type: ActivityType): boolean {
  return type === ActivityType.STRENGTH;
}

export function activitiesMatch(a: ActivityFingerprint, b: ActivityFingerprint): boolean {
  if (a.type !== b.type) {
    return false;
  }

  const timeDiff = Math.abs(a.date.getTime() - b.date.getTime());
  if (timeDiff > TIME_TOLERANCE_MS) {
    return false;
  }

  const aDurs = fingerprintDurations(a);
  const bDurs = fingerprintDurations(b);
  const aDist = fingerprintDistance(a);
  const bDist = fingerprintDistance(b);

  if (aDurs.length === 0 || bDurs.length === 0) {
    if (aDist !== null && bDist !== null && distancesClose(aDist, bDist)) {
      return true;
    }
    // STRENGTH without duration on either side: refuse time-only collapse.
    if (isDurationCriticalType(a.type)) {
      return false;
    }
    return timeDiff <= TIME_ONLY_TOLERANCE_MS;
  }

  if (anyDurationMatch(a, b)) {
    return true;
  }

  // STRENGTH: require a duration match — distance fallback does not apply.
  if (isDurationCriticalType(a.type)) {
    return false;
  }

  // Même séance, horloges différentes : Garmin moving vs Apple elapsed, distance quasi égale.
  if (aDist !== null && bDist !== null && distancesClose(aDist, bDist)) {
    return true;
  }

  return false;
}

function distanceFromMetrics(row: {
  runMetrics?: { distanceM: number | null } | null;
  bikeMetrics?: { distanceM: number | null } | null;
  swimMetrics?: { distanceM: number | null } | null;
  hikeMetrics?: { distanceM: number | null } | null;
}): number | null {
  return (
    positiveNumber(row.runMetrics?.distanceM) ??
    positiveNumber(row.bikeMetrics?.distanceM) ??
    positiveNumber(row.swimMetrics?.distanceM) ??
    positiveNumber(row.hikeMetrics?.distanceM)
  );
}

function toMatchedActivity(row: {
  id: string;
  type: ActivityType;
  date: Date;
  duration: number | null;
  garminId: string | null;
  stravaId: string | null;
  appleHealthId: string | null;
  source: string;
  rpe: number | null;
  feeling: string | null;
  mergedIntoId: string | null;
}): MatchedActivity {
  return {
    id: row.id,
    type: row.type,
    date: row.date,
    duration: row.duration,
    garminId: row.garminId,
    stravaId: row.stravaId,
    appleHealthId: row.appleHealthId,
    source: row.source,
    rpe: row.rpe,
    feeling: row.feeling,
    mergedIntoId: row.mergedIntoId,
  };
}

async function findByExternalId(
  athleteId: string,
  field: 'garminId' | 'stravaId' | 'appleHealthId',
  value: string,
  excludeId: string | undefined,
  db: Prisma.TransactionClient,
): Promise<MatchedActivity | null> {
  // External ids are unique per athlete only (ADR-194): two accounts may link one provider account.
  const match = await db.activity.findFirst({
    where: { athleteId, [field]: value },
    select: matchSelect,
  });
  if (!match || match.id === excludeId) {
    return null;
  }
  return toMatchedActivity(match);
}

type ActivityCandidate = ActivityFingerprint & {
  garminId?: string | null;
  stravaId?: string | null;
  appleHealthId?: string | null;
  excludeId?: string;
};

/**
 * Cherche une activité existante par ID externe ou par empreinte
 * (type + heure de début + durée, ou distance proche si les durées divergent)
 * pour éviter les doublons Garmin / Strava / Apple Santé.
 */
export async function findMatchingActivity(
  athleteId: string,
  candidate: ActivityCandidate,
  db: Prisma.TransactionClient = prisma,
): Promise<MatchedActivity | null> {
  if (candidate.garminId) {
    const byGarmin = await findByExternalId(
      athleteId,
      'garminId',
      candidate.garminId,
      candidate.excludeId,
      db,
    );
    if (byGarmin) {
      return byGarmin;
    }
  }

  if (candidate.stravaId) {
    const byStrava = await findByExternalId(
      athleteId,
      'stravaId',
      candidate.stravaId,
      candidate.excludeId,
      db,
    );
    if (byStrava) {
      return byStrava;
    }
  }

  if (candidate.appleHealthId) {
    const byApple = await findByExternalId(
      athleteId,
      'appleHealthId',
      candidate.appleHealthId,
      candidate.excludeId,
      db,
    );
    if (byApple) {
      return byApple;
    }
  }

  // Absorbed multisport legs never match by fingerprint (the external-id lookups above
  // still find them, so a re-synced leg stays hidden instead of resurrecting).
  const nearby = await db.activity.findMany({
    where: {
      athleteId,
      ...visibleActivityWhere,
      type: candidate.type,
      date: {
        gte: subHours(candidate.date, 12),
        lte: addHours(candidate.date, 12),
      },
      ...(candidate.excludeId ? { id: { not: candidate.excludeId } } : {}),
    },
    select: matchSelect,
    orderBy: { date: 'desc' },
    take: 20,
  });

  const hit = nearby.find((n) =>
    activitiesMatch(candidate, {
      type: n.type,
      date: n.date,
      duration: n.duration,
      distanceM: distanceFromMetrics(n),
    }),
  );
  return hit ? toMatchedActivity(hit) : null;
}

/**
 * The activity a session already has, or the one `create` makes of it, one athlete's session at a
 * time: two sources bringing the same session together would each find none and make their own.
 * `create` writes with the client it is given and does nothing else: the lock holds a connection.
 */
export async function matchOrCreateActivity<Row>(
  athleteId: string,
  candidate: ActivityCandidate,
  create: (db: Prisma.TransactionClient) => Promise<Row>,
): Promise<{ match: MatchedActivity } | { created: Row }> {
  return prisma.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`activity-import:${athleteId}`}))`;
    const match = await findMatchingActivity(athleteId, candidate, tx);
    return match ? { match } : { created: await create(tx) };
  });
}

const matchSelect = {
  id: true,
  type: true,
  date: true,
  duration: true,
  garminId: true,
  stravaId: true,
  appleHealthId: true,
  source: true,
  rpe: true,
  feeling: true,
  mergedIntoId: true,
  runMetrics: { select: { distanceM: true } },
  bikeMetrics: { select: { distanceM: true } },
  swimMetrics: { select: { distanceM: true } },
  hikeMetrics: { select: { distanceM: true } },
} as const;
