import type { ActivityType, SessionIntensity } from '@prisma/client';
import type { EnduranceType } from './session-library';

/** A planned session done, and how hard the athlete said it was (0 to 10). */
export type FeltEffort = { type: ActivityType; intensity: SessionIntensity | null; rpe: number };

export type EffortBias = 'light' | 'heavy' | null;

/** What a hard session of each effort should feel like on the ten-point scale (Foster, Seiler). */
const EXPECTED_RPE: Partial<Record<SessionIntensity, number>> = {
  TEMPO: 5.5,
  THRESHOLD: 7,
  VO2MAX: 8,
};
/** A point and a half away over three sessions is no longer a mood. */
const BIAS_FROM = 1.5;
const MIN_SESSIONS = 3;

/**
 * Whether a sport's hard sessions have felt lighter or heavier than they should (ADR-229). A tempo
 * rated 3 or 4 for weeks is a tempo too easy: a coach adds work, and looks at the threshold.
 */
export function effortBias(felt: readonly FeltEffort[], sport: EnduranceType): EffortBias {
  const gaps = felt.flatMap(({ type, intensity, rpe }) => {
    const expected = intensity ? EXPECTED_RPE[intensity] : undefined;
    return type === sport && expected !== undefined ? [rpe - expected] : [];
  });
  if (gaps.length < MIN_SESSIONS) {
    return null;
  }
  const mean = gaps.reduce((sum, gap) => sum + gap, 0) / gaps.length;
  if (mean <= -BIAS_FROM) {
    return 'light';
  }
  return mean >= BIAS_FROM ? 'heavy' : null;
}
