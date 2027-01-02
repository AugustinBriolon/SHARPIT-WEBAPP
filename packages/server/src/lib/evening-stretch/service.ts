import type { Prisma } from '@prisma/client';
import { prisma } from '@sharpit/db/client';
import {
  projectEvenings,
  type EveningInputs,
  type V1Evening,
  type V1Evenings,
} from '@sharpit/app/lib/evening-stretch/evenings-v1';
import type { EveningSession } from '@sharpit/app/lib/evening-stretch/choose';
import type { EveningFocus } from '@sharpit/app/lib/evening-stretch/routine';
import {
  defaultEveningSettings,
  eveningSettingsSchema,
  readEveningSettings,
  type EveningSettings,
  type EveningSettingsPatch,
} from '@sharpit/app/lib/evening-stretch/settings';
import {
  zonesWithStrategy,
  type CatalogBodyPart,
  type ZoneCondition,
} from '@sharpit/app/lib/physical-health/sensitive-zones';
import { normalizeAthletePracticedSports } from '@sharpit/app/lib/practiced-sports';
import {
  athleteTimeZone,
  localDayAndMinute,
  minuteOfClock,
} from '@sharpit/server/lib/athlete-time-zone';
import { currentLocale } from '@sharpit/server/lib/locale/locale-context';
import { getTrainingZoneNotes } from '@sharpit/server/lib/queries';

/**
 * The stretching evenings (ADR-268): read from the week each time, never stored. Only what the
 * athlete, or the coach at their word, said of one evening is a row.
 */

const DAY_MS = 86_400_000;
/** Read behind the week shown, to see whether the last evenings were left aside. */
const WEEKS_BEHIND = 2;
const BEDTIME_NIGHTS = 14;
const DAY_MIN = 24 * 60;

const asDate = (dayId: string) => new Date(`${dayId}T00:00:00Z`);
const asDayId = (date: Date) => date.toISOString().slice(0, 10);
const moved = (dayId: string, days: number) =>
  asDayId(new Date(asDate(dayId).getTime() + days * DAY_MS));

/** The Monday of a day's week. */
export function mondayOf(dayId: string): string {
  return moved(dayId, -((asDate(dayId).getUTCDay() + 6) % 7));
}
const weekFrom = (monday: string) => Array.from({ length: 7 }, (_, index) => moved(monday, index));

const SESSION_SELECT = { date: true, type: true } as const;

/** What the days hold: what was done, and what is still to come. */
async function loadSessions(athleteId: string, from: string, to: string, today: string) {
  const range = { gte: asDate(from), lt: asDate(moved(to, 1)) };
  const [planned, done] = await Promise.all([
    prisma.plannedSession.findMany({
      where: { athleteId, date: range },
      select: {
        ...SESSION_SELECT,
        intensity: true,
        durationMin: true,
        startTime: true,
        completed: true,
        activityId: true,
      },
    }),
    prisma.activity.findMany({
      where: { athleteId, date: range },
      select: { ...SESSION_SELECT, id: true, duration: true },
    }),
  ]);
  const linked = new Set(planned.flatMap(({ activityId }) => (activityId ? [activityId] : [])));
  const endsAt = new Map<string, number>();
  const ends = (dayId: string, minute: number) =>
    endsAt.set(dayId, Math.max(endsAt.get(dayId) ?? 0, minute));

  const sessions: EveningSession[] = [];
  for (const one of planned) {
    const dayId = asDayId(one.date);
    // A past session nobody did loaded nothing.
    if (one.completed || dayId >= today) {
      const minutes = one.durationMin ?? 0;
      sessions.push({ dayId, type: one.type, intensity: one.intensity, minutes });
      const start = minuteOfClock(one.startTime);
      if (start !== null) {
        ends(dayId, start + minutes);
      }
    }
  }
  for (const one of done) {
    const dayId = asDayId(one.date);
    const minutes = Math.round((one.duration ?? 0) / 60);
    // An activity's date is the athlete's own clock, written as if it were UTC.
    ends(dayId, one.date.getUTCHours() * 60 + one.date.getUTCMinutes() + minutes);
    if (!linked.has(one.id)) {
      sessions.push({ dayId, type: one.type, intensity: null, minutes });
    }
  }
  return { sessions, endsAt };
}

/** The bedtime aimed at, else the middle one of the last two weeks. */
async function loadBedtime(
  athleteId: string,
  target: number | null,
  today: string,
): Promise<number | null> {
  if (target !== null) {
    return target;
  }
  const nights = await prisma.dailyHealth.findMany({
    where: {
      athleteId,
      date: { gte: asDate(moved(today, -BEDTIME_NIGHTS)) },
      sleepBedtimeMin: { not: null },
    },
    select: { sleepBedtimeMin: true },
  });
  const beds = nights
    .map(({ sleepBedtimeMin }) => sleepBedtimeMin ?? 0)
    // Past midnight comes after eleven at night, not before.
    .map((minute) => (minute < DAY_MIN / 2 ? minute + DAY_MIN : minute))
    .sort((a, b) => a - b);
  const middle = beds.at(Math.floor(beds.length / 2));
  return middle === undefined ? null : middle % DAY_MIN;
}

/** Places a stretch leaves alone: protected, or felt at the last reading. */
export function sparedGroups(zones: readonly ZoneCondition[], now: Date): Set<CatalogBodyPart> {
  const felt = zones.filter((zone) => (zone.severity ?? 0) > 0);
  const hurting = [
    ...zonesWithStrategy(zones, ['protect'], now),
    ...zonesWithStrategy(felt, ['progressive'], now),
  ];
  return new Set(hurting.flatMap(({ groups }) => groups));
}

const PROFILE_SELECT = {
  eveningStretches: true,
  practicedSports: true,
  sleepBedtimeTargetMin: true,
} as const;

async function loadSettings(athleteId: string, today: string) {
  const profile = await prisma.athleteProfile.findUnique({
    where: { id: athleteId },
    select: PROFILE_SELECT,
  });
  const { sports } = normalizeAthletePracticedSports(profile?.practicedSports ?? null);
  const stored = readEveningSettings(profile?.eveningStretches);
  return {
    sports,
    stored,
    bedtimeTarget: profile?.sleepBedtimeTargetMin ?? null,
    settings: stored ?? defaultEveningSettings(today, sports.includes('stretching') ? 2 : 0),
  };
}

async function save(athleteId: string, settings: EveningSettings): Promise<void> {
  await prisma.athleteProfile.update({
    where: { id: athleteId },
    data: { eveningStretches: settings as unknown as Prisma.InputJsonValue },
  });
}

async function athleteToday(athleteId: string, now: Date): Promise<string> {
  return localDayAndMinute(now, await athleteTimeZone(athleteId)).dayId;
}

/** A week's evenings; the current one without a day. */
export async function loadEvenings(
  athleteId: string,
  dayId?: string,
  now = new Date(),
): Promise<V1Evenings> {
  const today = await athleteToday(athleteId, now);
  const { sports, stored, settings, bedtimeTarget } = await loadSettings(athleteId, today);
  if (!stored && settings.perWeek > 0) {
    // Kept from the first look: the day it began says what may be read as left aside.
    await save(athleteId, settings);
  }
  const monday = mondayOf(dayId ?? today);
  const isCurrent = monday === mondayOf(today);
  const mondays = [
    ...(isCurrent
      ? Array.from({ length: WEEKS_BEHIND }, (_, index) =>
          moved(monday, -7 * (WEEKS_BEHIND - index)),
        )
      : []),
    monday,
  ];
  const [from, to] = [mondays[0]!, moved(monday, 6)];
  const [{ sessions, endsAt }, rows, bedtimeMin, zones] = await Promise.all([
    loadSessions(athleteId, from, to, today),
    prisma.eveningStretch.findMany({
      where: { athleteId, day: { gte: asDate(from), lte: asDate(to) } },
    }),
    loadBedtime(athleteId, bedtimeTarget, today),
    getTrainingZoneNotes(athleteId, now),
  ]);
  const input: EveningInputs = {
    settings,
    sports,
    sessions,
    endsAt,
    bedtimeMin,
    spared: sparedGroups(zones, now),
    today,
    locale: currentLocale(),
    words: rows.map((row) => ({ ...row, day: asDayId(row.day) })),
  };
  return projectEvenings(mondays.map(weekFrom), input);
}

export async function saveEveningSettings(
  athleteId: string,
  { keepsCount, ...patch }: EveningSettingsPatch,
  now = new Date(),
): Promise<V1Evenings> {
  const today = await athleteToday(athleteId, now);
  const { settings } = await loadSettings(athleteId, today);
  // Fewer were offered and something was answered, either way.
  const hasAnswered = keepsCount === true || (patch.perWeek ?? settings.perWeek) < settings.perWeek;
  const next = eveningSettingsSchema.parse({
    ...settings,
    ...patch,
    ...(hasAnswered ? { fewerAskedOn: today } : {}),
  });
  await save(athleteId, next);
  return loadEvenings(athleteId, undefined, now);
}

export type EveningChange = {
  status?: 'PLANNED' | 'DONE' | 'REMOVED';
  startMin?: number | null;
  minutes?: number | null;
  focus?: EveningFocus | null;
};

/** Says something of one evening: put there, done, moved to another hour, or taken away. */
export async function changeEvening(
  athleteId: string,
  dayId: string,
  change: EveningChange,
  now = new Date(),
): Promise<V1Evenings> {
  const day = asDate(dayId);
  await prisma.eveningStretch.upsert({
    where: { athleteId_day: { athleteId, day } },
    create: { athleteId, day, ...change },
    update: change,
  });
  return loadEvenings(athleteId, dayId, now);
}

/** The evening of a day as it stands after a change, for the coach to speak of it. */
export function eveningOn(evenings: V1Evenings, dayId: string): V1Evening | null {
  return evenings.evenings.find((evening) => evening.dayId === dayId) ?? null;
}
