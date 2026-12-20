/**
 * What an athlete says they do, sport by sport (ADR-218), for the weeks no recording covers: the
 * onboarding asks it of everyone, and the week engine reads it as it reads recorded activities
 * when there are none. Behaviour, not a label: how long they have practised, how often they went
 * these last four weeks, and the longest they can go today without stopping.
 */

export const BACKGROUND_SPORTS = ['run', 'bike', 'swim'] as const;
export type BackgroundSport = (typeof BACKGROUND_SPORTS)[number];

export const PRACTICE_SPANS = [
  'never',
  'returning',
  'under_1_year',
  '1_3_years',
  'over_3_years',
] as const;
export type PracticeSpan = (typeof PRACTICE_SPANS)[number];

/** Minutes without stopping the athlete can hold today; 0 is « not yet ». */
export const CONTINUOUS_MINUTES = [0, 5, 10, 20, 30, 45, 60, 90, 120, 180] as const;

export const MAX_DECLARED_SESSIONS = 7;

export type SportBackground = {
  span: PracticeSpan;
  /** Sessions a week, these last four weeks. */
  sessionsPerWeek: number;
  /** The longest the athlete can go today without stopping (a run without walking). */
  continuousMin: number;
};

export type TrainingBackground = {
  version: 1;
  sports: Partial<Record<BackgroundSport, SportBackground>>;
};

const isSpan = (value: unknown): value is PracticeSpan =>
  typeof value === 'string' && (PRACTICE_SPANS as readonly string[]).includes(value);

function sportOf(value: unknown): SportBackground | null {
  if (!value || typeof value !== 'object') {
    return null;
  }
  const { span, sessionsPerWeek, continuousMin } = value as Record<string, unknown>;
  if (!isSpan(span) || typeof sessionsPerWeek !== 'number' || typeof continuousMin !== 'number') {
    return null;
  }
  return {
    span,
    sessionsPerWeek: Math.max(0, Math.min(MAX_DECLARED_SESSIONS, Math.round(sessionsPerWeek))),
    continuousMin: Math.max(0, Math.round(continuousMin)),
  };
}

/** The stored column read back: what cannot be read is left out, never guessed. */
export function normalizeTrainingBackground(raw: unknown): TrainingBackground | null {
  const sports = (raw as { sports?: Record<string, unknown> } | null)?.sports;
  if (!sports || typeof sports !== 'object') {
    return null;
  }
  const read: TrainingBackground['sports'] = {};
  for (const sport of BACKGROUND_SPORTS) {
    const value = sportOf(sports[sport]);
    if (value) {
      read[sport] = value;
    }
  }
  return Object.keys(read).length > 0 ? { version: 1, sports: read } : null;
}
