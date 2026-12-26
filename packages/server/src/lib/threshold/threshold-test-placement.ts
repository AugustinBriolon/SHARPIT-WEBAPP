import type { ActivityType } from '@prisma/client';
import { prisma } from '@sharpit/db/client';
import {
  placeThresholdTest,
  PLACEMENT_HORIZON_DAYS,
  type PlacementSession,
  type TestPlacement,
  type TestReason,
} from '@sharpit/app/lib/threshold/test-placement';
import type { ThresholdTestSport } from '@sharpit/app/lib/threshold/threshold-tests';
import {
  sensitiveZonesFrom,
  sportZoneConflicts,
} from '@sharpit/app/lib/physical-health/sensitive-zones';
import { getActivityStatusStoreDb } from '@sharpit/server/lib/health/activity-status-service';
import { getActivePhysicalNotes, getActiveTrainingPlan } from '@sharpit/server/lib/queries';
import { listRestrictionsOverlapping } from '@sharpit/server/lib/travel-context/service';
import { findTravelSessionViolation } from '@sharpit/server/lib/travel-context/session-compatibility';

/**
 * Reads what a test's day depends on, then asks the rules (ADR-237). Called only when a sport is
 * owed a test: the thresholds page stays one read for everyone else.
 */

const DAY_MS = 86_400_000;
const RECENT_DAYS = 28;
const RACES_BEHIND_DAYS = 7;

const dayOf = (date: Date) => date.toISOString().slice(0, 10);

type Owed = { sport: ThresholdTestSport; reason: TestReason };

export async function proposeThresholdTest(
  athleteId: string,
  owed: readonly Owed[],
  now: Date,
): Promise<TestPlacement | null> {
  const today = new Date(`${dayOf(now)}T00:00:00.000Z`);
  const from = new Date(today.getTime() - 8 * DAY_MS);
  const to = new Date(today.getTime() + (PLACEMENT_HORIZON_DAYS + 7) * DAY_MS);
  const [sessions, races, plan, notes, restrictions, status, outings] = await Promise.all([
    prisma.plannedSession.findMany({
      where: { athleteId, date: { gte: from, lte: to } },
      select: {
        id: true,
        date: true,
        type: true,
        title: true,
        intensity: true,
        durationMin: true,
        completed: true,
        activityId: true,
        brickGroupId: true,
        garminWorkoutId: true,
        thresholdTest: true,
      },
    }),
    prisma.goal.findMany({
      where: {
        athleteId,
        kind: 'RACE',
        targetDate: { gte: new Date(today.getTime() - RACES_BEHIND_DAYS * DAY_MS) },
      },
      select: { targetDate: true },
    }),
    getActiveTrainingPlan(athleteId),
    getActivePhysicalNotes(athleteId),
    listRestrictionsOverlapping(prisma, athleteId, today, to),
    getActivityStatusStoreDb(prisma, athleteId),
    prisma.activity.groupBy({
      by: ['type'],
      where: { athleteId, date: { gte: new Date(today.getTime() - RECENT_DAYS * DAY_MS) } },
      _count: { _all: true },
    }),
  ]);
  // Sick, injured or resting: a maximal effort waits for the athlete to be back.
  if (status.status !== 'active') {
    return null;
  }
  const zones = sensitiveZonesFrom(notes);
  const sports = owed.map((entry) => entry.sport);
  return placeThresholdTest({
    today: dayOf(now),
    owed,
    sessions: sessions.map((session): PlacementSession => ({
      id: session.id,
      date: dayOf(session.date),
      type: session.type,
      title: session.title,
      intensity: session.intensity,
      durationMin: session.durationMin,
      done: session.completed || session.activityId !== null,
      fixed:
        session.brickGroupId !== null ||
        session.garminWorkoutId !== null ||
        session.thresholdTest !== null,
      isTest: session.thresholdTest !== null,
    })),
    races: races.flatMap((race) => (race.targetDate ? [dayOf(race.targetDate)] : [])),
    weeks: (plan?.weeks ?? []).map((week) => ({
      start: dayOf(week.weekStart),
      phase: week.phase,
      isDeload: week.isDeload,
    })),
    recentOutings: Object.fromEntries(outings.map((group) => [group.type, group._count._all])),
    painful: new Set(sports.filter((sport) => sportZoneConflicts(sport, zones).length > 0)),
    isClosed: (sport, date) =>
      findTravelSessionViolation(restrictions, { date, type: sport as ActivityType }) !== null,
  });
}
