/**
 * The guided threshold tests (ADR-157): one fixed protocol per sport, the figure it measures, and
 * when a sport is owed one. A plan built on an estimated threshold feels too hard or too easy —
 * both a reason to drop it in the first weeks — and the estimate only revises from efforts that
 * happened to be maximal. A test is an effort that is.
 *
 * Pure: no I/O, no React.
 */

import type { CoachEndurancePrescription } from '@sharpit/app/lib/planned-session/endurance/coach-endurance-prescription';

export const THRESHOLD_TEST_IDS = ['bike-ftp-20', 'run-threshold-30', 'swim-css'] as const;
export type ThresholdTestId = (typeof THRESHOLD_TEST_IDS)[number];

export type ThresholdTestSport = 'BIKE' | 'RUN' | 'SWIM';

export type ThresholdTest = {
  id: ThresholdTestId;
  sport: ThresholdTestSport;
  title: string;
  /** What the test measures and how, said to the athlete before it. */
  summary: string;
  durationMin: number;
  prescription: CoachEndurancePrescription;
};

export const THRESHOLD_TESTS: Record<ThresholdTestId, ThresholdTest> = {
  'bike-ftp-20': {
    id: 'bike-ftp-20',
    sport: 'BIKE',
    title: 'Test FTP · 20 min',
    summary:
      'Après un échauffement complet, 20 minutes au maximum que tu peux tenir de façon régulière. Ta FTP est 95 % de ta puissance moyenne sur ces 20 minutes. Capteur de puissance ou home trainer nécessaire.',
    durationMin: 60,
    prescription: {
      blocks: [
        { steps: [{ kind: 'warmup', minutes: 15, effort: 'ENDURANCE' }] },
        { steps: [{ kind: 'interval', minutes: 5, effort: 'VO2MAX', notes: 'Ouvre les jambes.' }] },
        { steps: [{ kind: 'recovery', minutes: 5, effort: 'RECOVERY' }] },
        {
          steps: [
            {
              kind: 'interval',
              minutes: 20,
              effort: 'RACE',
              notes:
                'Le test : le plus fort possible, régulier du début à la fin. Pas de départ trop rapide.',
            },
          ],
        },
        { steps: [{ kind: 'cooldown', minutes: 15, effort: 'RECOVERY' }] },
      ],
    },
  },
  'run-threshold-30': {
    id: 'run-threshold-30',
    sport: 'RUN',
    title: 'Test seuil · 30 min',
    summary:
      'Après l’échauffement, 30 minutes seul, au maximum que tu peux tenir, sur terrain plat. Ton allure seuil est ton allure moyenne sur les 30 minutes, ta FC seuil ta fréquence cardiaque moyenne sur les 20 dernières.',
    durationMin: 55,
    prescription: {
      blocks: [
        { steps: [{ kind: 'warmup', minutes: 15, effort: 'ENDURANCE' }] },
        {
          steps: [
            {
              kind: 'interval',
              minutes: 30,
              effort: 'RACE',
              notes: 'Le test : le plus fort possible sur 30 minutes, régulier, sur terrain plat.',
            },
          ],
        },
        { steps: [{ kind: 'cooldown', minutes: 10, effort: 'RECOVERY' }] },
      ],
    },
  },
  'swim-css': {
    id: 'swim-css',
    sport: 'SWIM',
    title: 'Test CSS · 400 + 200 m',
    summary:
      'Après l’échauffement, un 400 m puis un 200 m au maximum, avec 5 minutes de repos entre les deux. Note tes deux temps : ta CSS en découle.',
    durationMin: 40,
    prescription: {
      blocks: [
        { steps: [{ kind: 'warmup', meters: 400, effort: 'ENDURANCE' }] },
        {
          steps: [
            {
              kind: 'interval',
              meters: 400,
              effort: 'RACE',
              notes: 'À fond, régulier. Note ton temps.',
            },
          ],
        },
        { steps: [{ kind: 'rest', minutes: 5 }] },
        {
          steps: [
            { kind: 'interval', meters: 200, effort: 'RACE', notes: 'À fond. Note ton temps.' },
          ],
        },
        { steps: [{ kind: 'cooldown', meters: 200, effort: 'RECOVERY' }] },
      ],
      poolLengthM: 25,
    },
  },
};

export function isThresholdTestId(value: unknown): value is ThresholdTestId {
  return typeof value === 'string' && (THRESHOLD_TEST_IDS as readonly string[]).includes(value);
}

export function testForSport(sport: ThresholdTestSport): ThresholdTest {
  return Object.values(THRESHOLD_TESTS).find((test) => test.sport === sport)!;
}

// ─── Results ────────────────────────────────────────────────────────────────

/** The mean over the best `windowSec` of a 1 Hz series; null when the series is shorter. */
export function bestWindowMean(series: readonly number[], windowSec: number): number | null {
  if (windowSec <= 0 || series.length < windowSec) {
    return null;
  }
  let sum = 0;
  for (let i = 0; i < windowSec; i += 1) {
    sum += series[i];
  }
  let best = sum;
  for (let i = windowSec; i < series.length; i += 1) {
    sum += series[i] - series[i - windowSec];
    best = Math.max(best, sum);
  }
  return best / windowSec;
}

const FTP_SHARE = 0.95;
const TWENTY_MIN = 20 * 60;
const THIRTY_MIN = 30 * 60;

/** FTP from a 20-minute test: 95 % of the best 20 minutes' mean power. */
export function ftpFromTest(watts1Hz: readonly number[]): number | null {
  const mean = bestWindowMean(watts1Hz, TWENTY_MIN);
  return mean === null || mean < 50 ? null : Math.round(mean * FTP_SHARE);
}

/**
 * Threshold pace and heart rate from a 30-minute test (Friel): the pace over the fastest 30
 * minutes, and the heart rate over their last 20. Series at 1 Hz: cumulative distance in metres,
 * heart rate in bpm (empty when not recorded).
 */
export function runThresholdFromTest(
  distance1Hz: readonly number[],
  heartRate1Hz: readonly number[],
): { paceSecPerKm: number; lthr: number | null } | null {
  if (distance1Hz.length < THIRTY_MIN) {
    return null;
  }
  let bestStart = 0;
  let bestMetres = -1;
  for (let start = 0; start + THIRTY_MIN < distance1Hz.length; start += 1) {
    const metres = distance1Hz[start + THIRTY_MIN] - distance1Hz[start];
    if (metres > bestMetres) {
      bestMetres = metres;
      bestStart = start;
    }
  }
  if (bestMetres < 3000) {
    return null;
  }
  const paceSecPerKm = Math.round((THIRTY_MIN / bestMetres) * 1000);
  const lastTwenty = heartRate1Hz.slice(bestStart + 10 * 60, bestStart + THIRTY_MIN);
  const beats = lastTwenty.filter((value) => value > 40);
  const lthr =
    beats.length >= TWENTY_MIN * 0.8
      ? Math.round(beats.reduce((sum, value) => sum + value, 0) / beats.length)
      : null;
  return { paceSecPerKm, lthr };
}

/** CSS from the 400 m and 200 m times, in seconds per 100 m. */
export function cssFromTest(seconds400: number, seconds200: number): number | null {
  if (!(seconds400 > seconds200) || seconds200 <= 0) {
    return null;
  }
  const css = (seconds400 - seconds200) / 2;
  // Below 55 s/100 m is faster than the world record pace; above 4 min is a typo.
  return css < 55 || css > 240 ? null : Math.round(css * 10) / 10;
}

// ─── When a test is owed ─────────────────────────────────────────────────────

/** How long a measured threshold holds before a fresh test is worth it. */
export const TEST_FRESHNESS_DAYS = 84;
const DAY_MS = 86_400_000;

export type SportThresholdState = {
  sport: ThresholdTestSport;
  practiced: boolean;
  hasValue: boolean;
  /** Where the current value came from: test, garmin, manual, estimated — null when none. */
  source: string | null;
  /** When the last test of this sport was done, or null. */
  lastTestAt: Date | string | null;
  /** A test of this sport already in the plan, not done yet. */
  scheduled: boolean;
};

/**
 * The sports owed a test: practised, no test planned, and a threshold that is missing or only
 * estimated — or measured by a test more than twelve weeks ago. A value the athlete typed or the
 * watch measured is trusted: no test is pushed on it.
 */
export function thresholdTestsDue(
  states: readonly SportThresholdState[],
  now: Date,
): ThresholdTestSport[] {
  return states
    .filter((state) => state.practiced && !state.scheduled)
    .filter((state) => {
      if (!state.hasValue || state.source === null || state.source === 'estimated') {
        return true;
      }
      if (state.source !== 'test' || state.lastTestAt === null) {
        return false;
      }
      const at = new Date(state.lastTestAt).getTime();
      return now.getTime() - at > TEST_FRESHNESS_DAYS * DAY_MS;
    })
    .map((state) => state.sport);
}
