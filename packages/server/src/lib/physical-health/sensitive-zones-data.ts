import 'server-only';

import { prisma } from '@sharpit/db/client';
import type { AuditableSession } from '@sharpit/app/lib/physical-health/sensitive-zone-audit';
import type { V1ZoneSession, ZoneNote } from '@sharpit/app/lib/physical-health/sensitive-zones-v1';
import { getPhysicalNotes } from '@sharpit/server/lib/queries';

/** The three weeks a plan is written for — what "upcoming" means on the zone. */
const UPCOMING_DAYS = 21;
/** A reading is tied to a session of the last three days: the morning after one, at most. */
const RECENT_DAYS = 3;
const RECENT_LIMIT = 6;
const DAY_MS = 86_400_000;

const SPORT_WORDS: Record<string, string> = {
  RUN: 'Course',
  BIKE: 'Vélo',
  SWIM: 'Natation',
  STRENGTH: 'Renfo',
  MOBILITY: 'Mobilité',
  HIKE: 'Randonnée',
  BRICK: 'Enchaînement',
};

type SessionRow = { id: string; title: string | null; type: string; date: Date };

function asZoneSession(row: SessionRow, kind: V1ZoneSession['kind']): V1ZoneSession {
  const sport = SPORT_WORDS[row.type] ?? 'Séance';
  return {
    id: row.id,
    kind,
    title: row.title?.trim() || sport,
    type: row.type,
    date: row.date.toISOString(),
  };
}

const SESSION_SELECT = { id: true, title: true, type: true, date: true } as const;

/** The sessions done in the last three days and today's planned ones, newest first. */
async function recentSessions(athleteId: string, now: Date): Promise<V1ZoneSession[]> {
  const since = new Date(now.getTime() - RECENT_DAYS * DAY_MS);
  const [done, planned] = await Promise.all([
    prisma.activity.findMany({
      where: { athleteId, date: { gte: since, lte: now } },
      select: SESSION_SELECT,
      orderBy: { date: 'desc' },
      take: RECENT_LIMIT,
    }),
    prisma.plannedSession.findMany({
      where: { athleteId, completed: false, date: { gte: since, lte: now } },
      select: SESSION_SELECT,
      orderBy: { date: 'desc' },
      take: RECENT_LIMIT,
    }),
  ]);
  return [
    ...done.map((row) => asZoneSession(row, 'activity')),
    ...planned.map((row) => asZoneSession(row, 'planned')),
  ]
    .sort((a, b) => b.date.localeCompare(a.date))
    .slice(0, RECENT_LIMIT);
}

/** The sessions the readings point at, so the timeline names them. */
async function linkedSessions(athleteId: string, notes: readonly ZoneNote[]) {
  const readings = notes.flatMap((note) => note.checkins);
  const activityIds = [...new Set(readings.flatMap((c) => (c.activityId ? [c.activityId] : [])))];
  const plannedIds = [
    ...new Set(readings.flatMap((c) => (c.plannedSessionId ? [c.plannedSessionId] : []))),
  ];
  const [done, planned] = await Promise.all([
    activityIds.length
      ? prisma.activity.findMany({
          where: { athleteId, id: { in: activityIds } },
          select: SESSION_SELECT,
        })
      : [],
    plannedIds.length
      ? prisma.plannedSession.findMany({
          where: { athleteId, id: { in: plannedIds } },
          select: SESSION_SELECT,
        })
      : [],
  ]);
  return [
    ...done.map((row) => asZoneSession(row, 'activity')),
    ...planned.map((row) => asZoneSession(row, 'planned')),
  ];
}

export async function loadSensitiveZoneInputs(
  athleteId: string,
  now: Date,
): Promise<{
  notes: ZoneNote[];
  sessions: AuditableSession[];
  recentSessions: V1ZoneSession[];
  linkedSessions: V1ZoneSession[];
}> {
  const [notes, sessions, recent] = await Promise.all([
    getPhysicalNotes(athleteId),
    prisma.plannedSession.findMany({
      where: {
        athleteId,
        completed: false,
        date: { gte: now, lte: new Date(now.getTime() + UPCOMING_DAYS * DAY_MS) },
      },
      select: {
        id: true,
        date: true,
        title: true,
        type: true,
        completed: true,
        strengthPrescription: true,
      },
    }),
    recentSessions(athleteId, now),
  ]);
  return {
    notes,
    sessions,
    recentSessions: recent,
    linkedSessions: await linkedSessions(athleteId, notes),
  };
}
