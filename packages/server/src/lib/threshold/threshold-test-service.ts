import { Prisma } from '@prisma/client';
import { prisma } from '@sharpit/db/client';
import { resolveEnduranceFieldsForPersist } from '@sharpit/app/lib/planned-session/endurance/coach-endurance-prescription';
import { normalizeAthletePracticedSports } from '@sharpit/app/lib/practiced-sports/catalog';
import {
  THRESHOLD_TESTS,
  cssFromTest,
  ftpFromTest,
  isThresholdTestId,
  runThresholdFromTest,
  testForSport,
  thresholdTestsDue,
  type ThresholdTestId,
  type ThresholdTestSport,
} from '@sharpit/app/lib/threshold/threshold-tests';
import { byUse, reasonFor, type TestReason } from '@sharpit/app/lib/threshold/test-placement';
import { proposeThresholdTest } from './threshold-test-placement';
import { createThresholdSnapshot, upsertAthleteProfile } from '@sharpit/server/lib/queries';
import { resample1Hz } from '@sharpit/server/lib/training/records/records';

/**
 * The guided threshold tests, read and written (ADR-157): which sport is owed one, a test put in
 * the plan, the figure a done test measured, and that figure applied to the profile. The rules
 * live in `@sharpit/app/lib/threshold/threshold-tests`.
 */

/** A done test's result is offered this long; after that it is history. */
const RESULT_WINDOW_DAYS = 21;
const DAY_MS = 86_400_000;

type ThresholdValues = {
  ftpW: number | null;
  runThresholdPaceSecPerKm: number | null;
  lthr: number | null;
  swimCssSecPer100m: number | null;
};

/** The profile fields a sport's test measures. */
const FIELDS: Record<ThresholdTestSport, (keyof ThresholdValues)[]> = {
  BIKE: ['ftpW'],
  RUN: ['runThresholdPaceSecPerKm', 'lthr'],
  SWIM: ['swimCssSecPer100m'],
};

const SPORT_OF_PRACTICE: Record<string, ThresholdTestSport[]> = {
  bike: ['BIKE'],
  run: ['RUN'],
  swim: ['SWIM'],
  triathlon: ['BIKE', 'RUN', 'SWIM'],
};

function practicedTestSports(raw: unknown): Set<ThresholdTestSport> {
  return new Set(
    normalizeAthletePracticedSports(raw).sports.flatMap((sport) => SPORT_OF_PRACTICE[sport] ?? []),
  );
}

export type ThresholdTestResult = {
  sessionId: string;
  testId: ThresholdTestId;
  date: string;
  /** What the test measured; null for a swim test until its two times are given. */
  measured: Partial<ThresholdValues> | null;
  current: Partial<ThresholdValues>;
  /** The swim test is read from the athlete's two times, not from the watch. */
  needsSwimTimes: boolean;
};

export type ThresholdTestProposal = {
  sport: ThresholdTestSport;
  testId: ThresholdTestId;
  title: string;
  reason: TestReason;
  /** yyyy-MM-dd */
  date: string;
  replaces: { sessionId: string; title: string | null };
};

export type ThresholdTestStatus = {
  due: { sport: ThresholdTestSport; testId: ThresholdTestId; title: string; summary: string }[];
  scheduled: { sessionId: string; testId: ThresholdTestId; date: string }[];
  /** The one test worth proposing now, on its day, in place of a session (ADR-237). */
  proposal: ThresholdTestProposal | null;
  results: ThresholdTestResult[];
};

const dayOf = (date: Date) => date.toISOString().slice(0, 10);

function currentValues(profile: Partial<ThresholdValues> | null, sport: ThresholdTestSport) {
  return Object.fromEntries(FIELDS[sport].map((field) => [field, profile?.[field] ?? null]));
}

type StreamData = { time?: number[]; watts?: number[]; distance?: number[]; heartrate?: number[] };

function bikeResult(raw: StreamData & { time: number[] }): Partial<ThresholdValues> | null {
  const ftpW = raw.watts?.length ? ftpFromTest(resample1Hz(raw.time, raw.watts)) : null;
  return ftpW === null ? null : { ftpW };
}

function runResult(raw: StreamData & { time: number[] }): Partial<ThresholdValues> | null {
  if (!raw.distance?.length) {
    return null;
  }
  const heartRate = raw.heartrate?.length ? resample1Hz(raw.time, raw.heartrate) : [];
  const result = runThresholdFromTest(resample1Hz(raw.time, raw.distance), heartRate);
  if (!result) {
    return null;
  }
  return {
    runThresholdPaceSecPerKm: result.paceSecPerKm,
    ...(result.lthr ? { lthr: result.lthr } : {}),
  };
}

/** What the linked recording measured, for a bike or run test; null when it cannot say. */
async function measuredFromRecording(
  testId: ThresholdTestId,
  activityId: string,
): Promise<Partial<ThresholdValues> | null> {
  const stream = await prisma.activityStream.findFirst({
    where: { activityId, available: true },
    select: { data: true },
  });
  const raw = stream?.data as StreamData | null | undefined;
  if (!raw?.time?.length) {
    return null;
  }
  const recording = raw as StreamData & { time: number[] };
  if (testId === 'bike-ftp-20') {
    return bikeResult(recording);
  }
  return testId === 'run-threshold-30' ? runResult(recording) : null;
}

/** Best effort: the status is read without its proposal rather than not at all. */
async function proposalFor(
  athleteId: string,
  states: readonly { sport: ThresholdTestSport; hasValue: boolean; source: string | null }[],
  due: readonly ThresholdTestSport[],
  now: Date,
): Promise<ThresholdTestProposal | null> {
  if (due.length === 0) {
    return null;
  }
  const owed = states
    .filter((state) => due.includes(state.sport))
    .map((state) => ({ sport: state.sport, reason: reasonFor(state) }));
  try {
    const placed = await proposeThresholdTest(athleteId, byUse(owed), now);
    if (!placed) {
      return null;
    }
    const { id, title } = testForSport(placed.sport);
    return { ...placed, testId: id, title };
  } catch (error) {
    console.error('[threshold-tests] proposal', { hasError: Boolean(error) });
    return null;
  }
}

export async function loadThresholdTestStatus(
  athleteId: string,
  now: Date = new Date(),
): Promise<ThresholdTestStatus> {
  const [profile, snapshots, tests] = await Promise.all([
    prisma.athleteProfile.findUnique({
      where: { id: athleteId },
      select: {
        practicedSports: true,
        ftpW: true,
        lthr: true,
        runThresholdPaceSecPerKm: true,
        swimCssSecPer100m: true,
      },
    }),
    prisma.athleteThresholdSnapshot.findMany({
      where: { profileId: athleteId },
      orderBy: { createdAt: 'desc' },
      take: 40,
    }),
    prisma.plannedSession.findMany({
      where: { athleteId, thresholdTest: { not: null } },
      orderBy: { date: 'desc' },
      take: 20,
      select: { id: true, date: true, thresholdTest: true, activityId: true, completed: true },
    }),
  ]);

  const practiced = practicedTestSports(profile?.practicedSports);
  const today = dayOf(now);
  const scheduled = tests.filter(
    (test) => !test.activityId && !test.completed && dayOf(test.date) >= today,
  );

  const states = (['BIKE', 'RUN', 'SWIM'] as const).map((sport) => {
    const [field] = FIELDS[sport];
    const latest = snapshots.find((snapshot) => snapshot[field] !== null);
    const lastTest = snapshots.find(
      (snapshot) => snapshot.source === 'test' && snapshot[field] !== null,
    );
    return {
      sport,
      practiced: practiced.has(sport),
      hasValue: profile?.[field] !== null && profile?.[field] !== undefined,
      source: latest?.source ?? null,
      lastTestAt: lastTest?.createdAt ?? null,
      scheduled: scheduled.some(
        (test) =>
          isThresholdTestId(test.thresholdTest) &&
          THRESHOLD_TESTS[test.thresholdTest].sport === sport,
      ),
    };
  });

  const results: ThresholdTestResult[] = [];
  for (const test of tests) {
    if (!isThresholdTestId(test.thresholdTest) || !test.activityId) {
      continue;
    }
    if (now.getTime() - test.date.getTime() > RESULT_WINDOW_DAYS * DAY_MS) {
      continue;
    }
    const { sport } = THRESHOLD_TESTS[test.thresholdTest];
    // Applied already: a test snapshot of this sport written after the test.
    const applied = snapshots.some(
      (snapshot) =>
        snapshot.source === 'test' &&
        snapshot[FIELDS[sport][0]] !== null &&
        snapshot.createdAt >= test.date,
    );
    if (applied) {
      continue;
    }
    const needsSwimTimes = test.thresholdTest === 'swim-css';
    results.push({
      sessionId: test.id,
      testId: test.thresholdTest,
      date: dayOf(test.date),
      measured: needsSwimTimes
        ? null
        : await measuredFromRecording(test.thresholdTest, test.activityId),
      current: currentValues(profile, sport),
      needsSwimTimes,
    });
  }

  const dueSports = thresholdTestsDue(states, now);
  return {
    proposal: await proposalFor(athleteId, states, dueSports, now),
    due: dueSports.map((sport) => {
      const test = testForSport(sport);
      return { sport, testId: test.id, title: test.title, summary: test.summary };
    }),
    scheduled: scheduled.map((test) => ({
      sessionId: test.id,
      testId: test.thresholdTest as ThresholdTestId,
      date: dayOf(test.date),
    })),
    results,
  };
}

/** A test as its fixed protocol, ready to be stored. */
function testSessionData(testId: ThresholdTestId) {
  const test = THRESHOLD_TESTS[testId];
  const { endurancePrescription, description } = resolveEnduranceFieldsForPersist({
    type: test.sport,
    // No session intensity: the measured efforts carry no effort, so they get no target to cap them.
    intensity: null,
    endurancePrescription: test.prescription,
  });
  return {
    type: test.sport,
    title: test.title,
    description: `${test.summary}\n\n${description ?? ''}`.trim(),
    endurancePrescription: endurancePrescription ?? undefined,
    durationMin: test.durationMin,
    intensity: 'THRESHOLD' as const,
    isKey: true,
    thresholdTest: testId,
  };
}

/**
 * Puts a test in the plan on `date` (yyyy-MM-dd). With `replacesSessionId`, the session planned
 * becomes the test and keeps its day and hour: the week gains no hard session.
 */
export async function scheduleThresholdTest(
  athleteId: string,
  testId: ThresholdTestId,
  date: string,
  replacesSessionId?: string,
) {
  const data = testSessionData(testId);
  if (!replacesSessionId) {
    return prisma.plannedSession.create({
      data: { athleteId, date: new Date(`${date}T00:00:00.000Z`), ...data },
      select: { id: true, date: true },
    });
  }
  // The same conditions as the proposal: the plan may have moved since it was read.
  const { count } = await prisma.plannedSession.updateMany({
    where: {
      id: replacesSessionId,
      athleteId,
      type: data.type,
      date: new Date(`${date}T00:00:00.000Z`),
      completed: false,
      activityId: null,
      brickGroupId: null,
      garminWorkoutId: null,
      thresholdTest: null,
    },
    data: { ...data, routines: Prisma.DbNull },
  });
  if (count === 0) {
    throw new ThresholdTestError('session_moved');
  }
  return { id: replacesSessionId, date: new Date(`${date}T00:00:00.000Z`) };
}

export class ThresholdTestError extends Error {
  constructor(readonly code: 'not_found' | 'no_result' | 'invalid_times' | 'session_moved') {
    super(code);
  }
}

/**
 * Writes what the test measured to the profile and keeps it as a `test` snapshot, the history the
 * zones page reads. A swim test is read from its two times.
 */
export async function applyThresholdTestResult(
  athleteId: string,
  sessionId: string,
  swimTimes?: { seconds400: number; seconds200: number },
): Promise<Partial<ThresholdValues>> {
  const session = await prisma.plannedSession.findFirst({
    where: { id: sessionId, athleteId, thresholdTest: { not: null } },
    select: { thresholdTest: true, activityId: true },
  });
  if (!session || !isThresholdTestId(session.thresholdTest)) {
    throw new ThresholdTestError('not_found');
  }
  let measured: Partial<ThresholdValues> | null;
  if (session.thresholdTest === 'swim-css') {
    const css = swimTimes ? cssFromTest(swimTimes.seconds400, swimTimes.seconds200) : null;
    if (css === null) {
      throw new ThresholdTestError('invalid_times');
    }
    measured = { swimCssSecPer100m: css };
  } else {
    measured = session.activityId
      ? await measuredFromRecording(session.thresholdTest, session.activityId)
      : null;
  }
  if (!measured) {
    throw new ThresholdTestError('no_result');
  }
  await upsertAthleteProfile(athleteId, measured);
  await createThresholdSnapshot(athleteId, { source: 'test', ...measured });
  return measured;
}
