import { median } from '@sharpit/app/lib/journal/journal-habit-analysis';
import { visibleActivityWhere } from '@sharpit/app/lib/query/activity-include';
import { analyzeSleep, type SleepEntryInput } from '@sharpit/app/lib/sleep/sleep';
import { estimateActivityLoad } from '@sharpit/app/lib/training/load/activity-load';
import { prisma } from '@sharpit/db/client';
import { trainingDayIdFromDate } from '@sharpit/server/lib/journal/journal-habit-analysis-load';
import { getHealthEntries, getPlannedSessions } from '@sharpit/server/lib/queries';
import { loadDailyTrainingStressEntries } from '@sharpit/server/lib/training/pmc/pmc-server';

/** As many weeks as the review's page draws. */
export const REVIEW_WEEKS_SHOWN = 11;
/** What is usual is read on the eight weeks before, four at least. */
const USUAL_WEEKS = 8;
const USUAL_WEEKS_NEEDED = 4;
/** From there up a session went as planned; under the other, it is worth a word. */
const WENT_WELL = 90;
const WENT_OFF = 85;
/** Bedtimes this close, on this many nights, are worth saying. */
const REGULAR_WITHIN_MIN = 30;
const REGULAR_NIGHTS = 5;
const MOST_HIGHLIGHTS = 2;

type DayLoad = { date: Date; load: number };
type Night = SleepEntryInput & { date: Date | string; sleepMinutes: number | null };
type DoneSession = {
  id: string;
  type: string;
  title: string | null;
  date: Date;
  minutes: number;
  /** What it weighs beside the day's other sessions, on any scale. */
  weight: number;
};
type PlannedInWeek = {
  activityId: string | null;
  type: string;
  title: string;
  date: Date;
  completed: boolean;
  isKey: boolean;
  analysis: { verdict?: string; complianceScore?: number; scoreTags?: string[] } | null;
};

export type V1ReviewHighlight =
  | {
      kind: 'session';
      tone: 'good' | 'off';
      activityId: string;
      type: string;
      title: string;
      trainingDayId: string;
      verdict: string;
      tags: string[];
    }
  | { kind: 'bedtime'; withinMin: number; nights: number };

export type V1ReviewWeek = {
  weekStart: string;
  /** Monday to Sunday, each with the night that followed it. */
  days: {
    trainingDayId: string;
    load: number;
    sessions: {
      activityId: string;
      type: string;
      title: string | null;
      minutes: number;
      load: number;
    }[];
    sleptMin: number | null;
  }[];
  load: number;
  /** The median of the weeks before; null while there are too few of them. */
  usualLoad: number | null;
  minutes: number;
  sleptMin: number | null;
  planned: number;
  completed: number;
  /** Two at most, in the order of the week. */
  highlights: V1ReviewHighlight[];
  /** Up to the last one shown, oldest first. */
  weeks: { weekStart: string; load: number; sleptMin: number | null }[];
};

/** In UTC: a day added on the machine's clock loses an hour when the season changes. */
const addDays = (date: Date, days: number) => new Date(date.getTime() + days * 86_400_000);

/** A database day is midnight UTC: weeks are counted there, whatever the machine's own zone. */
function mondayOf(day: string): Date {
  const date = new Date(`${day}T00:00:00.000Z`);
  return addDays(date, -((date.getUTCDay() + 6) % 7));
}

const mean = (values: number[]) =>
  values.length ? Math.round(values.reduce((sum, value) => sum + value, 0) / values.length) : null;

/** Loads by week, from Monday; a week with nothing done has none. */
function loadByWeek(loads: DayLoad[]): Map<string, number> {
  const weeks = new Map<string, number>();
  for (const { date, load } of loads) {
    const key = trainingDayIdFromDate(mondayOf(trainingDayIdFromDate(date)));
    weeks.set(key, (weeks.get(key) ?? 0) + load);
  }
  return weeks;
}

/** The median of the weeks before `weekStart` that held something: one race does not move it. */
export function usualWeeklyLoad(loads: DayLoad[], weekStart: string): number | null {
  const weeks = loadByWeek(loads);
  const before = Array.from({ length: USUAL_WEEKS }, (_, index) =>
    weeks.get(trainingDayIdFromDate(addDays(mondayOf(weekStart), -7 * (index + 1)))),
  ).filter((load): load is number => load !== undefined && load > 0);
  return before.length >= USUAL_WEEKS_NEEDED ? Math.round(median(before)) : null;
}

/** The day's load is the Core's; its sessions share it by what each weighs. */
function sharesOf(sessions: DoneSession[], dayLoad: number) {
  const whole = sessions.reduce((sum, session) => sum + session.weight, 0);
  return sessions.map(({ id, type, title, minutes, weight }) => ({
    activityId: id,
    type,
    title,
    minutes,
    load: Math.round(whole > 0 ? (dayLoad * weight) / whole : dayLoad / sessions.length),
  }));
}

function sessionHighlight(planned: PlannedInWeek, tone: 'good' | 'off'): V1ReviewHighlight {
  return {
    kind: 'session',
    tone,
    activityId: planned.activityId!,
    type: planned.type,
    title: planned.title,
    trainingDayId: trainingDayIdFromDate(planned.date),
    verdict: planned.analysis!.verdict!,
    tags: planned.analysis!.scoreTags ?? [],
  };
}

/** The best kept session, the one furthest from its plan, then the bedtimes: what the week is told by. */
function highlightsOf(planned: PlannedInWeek[], nights: Night[]): V1ReviewHighlight[] {
  const read = planned.filter(
    (one) =>
      one.completed && one.activityId && one.analysis?.verdict && one.analysis.complianceScore,
  );
  const score = (one: PlannedInWeek) => one.analysis!.complianceScore!;
  const [good] = read
    .filter((one) => one.analysis!.verdict === 'AS_PLANNED' && score(one) >= WENT_WELL)
    .sort((a, b) => Number(b.isKey) - Number(a.isKey) || score(b) - score(a));
  const [off] = read
    .filter((one) => one.analysis!.verdict !== 'AS_PLANNED' && score(one) < WENT_OFF)
    .sort((a, b) => score(a) - score(b));
  const told = [good && ([good, 'good'] as const), off && ([off, 'off'] as const)]
    .flatMap((one) => (one ? [one] : []))
    .sort(([a], [b]) => a.date.getTime() - b.date.getTime())
    .map(([one, tone]) => sessionHighlight(one, tone));

  const slept = nights.filter((night) => night.sleepMinutes).length;
  const within = analyzeSleep(nights).regularityMin;
  const bedtime: V1ReviewHighlight[] =
    within !== null && within <= REGULAR_WITHIN_MIN && slept >= REGULAR_NIGHTS
      ? [{ kind: 'bedtime', withinMin: Math.round(within), nights: slept }]
      : [];
  return [...told, ...bedtime].slice(0, MOST_HIGHLIGHTS);
}

/** Everything the page draws of a week, from what was read around it. */
export function buildReviewWeek(input: {
  weekStart: string;
  /** The last week the page offers. */
  lastWeek: string;
  loads: DayLoad[];
  sessions: DoneSession[];
  nights: Night[];
  planned: PlannedInWeek[];
}): V1ReviewWeek {
  const { weekStart, lastWeek, loads, sessions, nights, planned } = input;
  const monday = mondayOf(weekStart);
  const loadByDay = new Map(loads.map(({ date, load }) => [trainingDayIdFromDate(date), load]));
  const nightByDay = new Map(
    nights.map((night) => [trainingDayIdFromDate(new Date(night.date)), night]),
  );
  // A night is filed on the morning it ends: the one that followed a day is the next day's.
  const nightAfter = (day: Date) => nightByDay.get(trainingDayIdFromDate(addDays(day, 1)));
  const sleptIn = (start: Date) =>
    mean(
      Array.from({ length: 7 }, (_, i) => nightAfter(addDays(start, i))?.sleepMinutes).filter(
        (m) => !!m,
      ) as number[],
    );

  const days = Array.from({ length: 7 }, (_, index) => {
    const date = addDays(monday, index);
    const day = trainingDayIdFromDate(date);
    const load = loadByDay.get(day) ?? 0;
    const done = sessions
      .filter((session) => trainingDayIdFromDate(session.date) === day)
      .sort((a, b) => a.date.getTime() - b.date.getTime());
    return {
      trainingDayId: day,
      load: Math.round(load),
      sessions: sharesOf(done, load),
      sleptMin: nightAfter(date)?.sleepMinutes ?? null,
    };
  });

  const byWeek = loadByWeek(loads);
  const [firstWeek] = [...byWeek.keys()].sort();
  const weeks = Array.from({ length: REVIEW_WEEKS_SHOWN }, (_, index) => {
    const start = addDays(mondayOf(lastWeek), -7 * (REVIEW_WEEKS_SHOWN - 1 - index));
    const key = trainingDayIdFromDate(start);
    return { weekStart: key, load: Math.round(byWeek.get(key) ?? 0), sleptMin: sleptIn(start) };
  }).filter((week) => firstWeek !== undefined && week.weekStart >= firstWeek);

  return {
    weekStart: trainingDayIdFromDate(monday),
    days,
    load: Math.round(days.reduce((sum, day) => sum + day.load, 0)),
    usualLoad: usualWeeklyLoad(loads, weekStart),
    minutes: days.flatMap((day) => day.sessions).reduce((sum, session) => sum + session.minutes, 0),
    sleptMin: sleptIn(monday),
    planned: planned.length,
    completed: planned.filter((session) => session.completed).length,
    highlights: highlightsOf(
      planned,
      Array.from({ length: 7 }, (_, index) => nightAfter(addDays(monday, index))).flatMap((n) =>
        n ? [n] : [],
      ),
    ),
    weeks,
  };
}

/** The week of `day`, read when asked: a review kept for months still gets it (ADR-266). */
export async function loadReviewWeek(
  athleteId: string,
  day: string,
  today: string,
): Promise<V1ReviewWeek> {
  const monday = mondayOf(day);
  const sunday = addDays(monday, 6);
  const lastOver = addDays(mondayOf(today), -7);
  const last = monday > lastOver ? monday : lastOver;
  const first = addDays(monday < last ? monday : last, -7 * (REVIEW_WEEKS_SHOWN + USUAL_WEEKS));
  const nightsRead = Math.round((last.getTime() - first.getTime()) / 86_400_000) + 9;

  const [loads, activities, health, planned] = await Promise.all([
    loadDailyTrainingStressEntries(athleteId, { since: first, refDate: addDays(last, 7) }),
    prisma.activity.findMany({
      where: { athleteId, ...visibleActivityWhere, date: { gte: monday, lt: addDays(monday, 7) } },
      select: {
        id: true,
        type: true,
        title: true,
        date: true,
        duration: true,
        load: true,
        bikeMetrics: { select: { tss: true } },
      },
    }),
    getHealthEntries(athleteId, nightsRead, addDays(last, 7)),
    getPlannedSessions(athleteId, { from: monday, to: sunday }),
  ]);

  return buildReviewWeek({
    weekStart: trainingDayIdFromDate(monday),
    lastWeek: trainingDayIdFromDate(last),
    loads,
    sessions: activities.map((activity) => ({
      id: activity.id,
      type: activity.type,
      title: activity.title,
      date: activity.date,
      minutes: Math.round((activity.duration ?? 0) / 60),
      weight: estimateActivityLoad(activity),
    })),
    nights: health as unknown as Night[],
    planned: planned as unknown as PlannedInWeek[],
  });
}
