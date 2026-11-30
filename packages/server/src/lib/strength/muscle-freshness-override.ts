import { redis } from '@sharpit/server/lib/redis';
import {
  MUSCLES,
  applyFreshnessOverrides,
  loadMuscleFreshness,
  type Muscle,
  type MuscleFreshness,
} from '@sharpit/server/lib/strength/muscle-freshness';

/**
 * What the athlete says of a muscle (ADR-158): « my quads are more tired than that ». The
 * computed freshness only knows what was logged — a long walk, a move, a hard day at work do not
 * show — so the athlete can set a muscle's freshness. The word holds 48 hours, then the
 * computation takes over again: a feeling is about now, not a standing setting. Kept in Redis,
 * whose expiry is exactly that.
 */

export const OVERRIDE_TTL_SECONDS = 48 * 3600;

export type MuscleFreshnessOverride = { freshnessPct: number; at: string };

const key = (athleteId: string, muscle: Muscle) =>
  `muscle-freshness:override:${athleteId}:${muscle}`;

export function isMuscle(value: unknown): value is Muscle {
  return typeof value === 'string' && (MUSCLES as readonly string[]).includes(value);
}

export function canOverride(): boolean {
  return redis !== null;
}

/** Sets a muscle's freshness for the next 48 hours; null gives it back to the computation. */
export async function setMuscleFreshnessOverride(
  athleteId: string,
  muscle: Muscle,
  freshnessPct: number | null,
  now: Date = new Date(),
): Promise<void> {
  if (!redis) {
    return;
  }
  if (freshnessPct === null) {
    await redis.del(key(athleteId, muscle));
    return;
  }
  const value: MuscleFreshnessOverride = {
    freshnessPct: Math.max(0, Math.min(100, Math.round(freshnessPct))),
    at: now.toISOString(),
  };
  await redis.set(key(athleteId, muscle), JSON.stringify(value), { ex: OVERRIDE_TTL_SECONDS });
}

/** The muscles the athlete has set, still within their 48 hours. A failed read is no override. */
export async function loadMuscleFreshnessOverrides(
  athleteId: string,
): Promise<Partial<Record<Muscle, MuscleFreshnessOverride>>> {
  if (!redis) {
    return {};
  }
  try {
    const values = await redis.mget<(MuscleFreshnessOverride | string | null)[]>(
      ...MUSCLES.map((muscle) => key(athleteId, muscle)),
    );
    const overrides: Partial<Record<Muscle, MuscleFreshnessOverride>> = {};
    MUSCLES.forEach((muscle, index) => {
      const raw = values[index];
      const parsed = typeof raw === 'string' ? (JSON.parse(raw) as MuscleFreshnessOverride) : raw;
      if (parsed && typeof parsed.freshnessPct === 'number') {
        overrides[muscle] = parsed;
      }
    });
    return overrides;
  } catch (error) {
    console.error('[muscle-freshness] overrides', { hasError: Boolean(error) });
    return {};
  }
}

/** Freshness as the athlete and the plan should read it: computed, with the athlete's word over it. */
export async function loadMuscleFreshnessForAthlete(
  athleteId: string,
  asOf: Date,
): Promise<MuscleFreshness[]> {
  const [computed, overrides] = await Promise.all([
    loadMuscleFreshness(athleteId, asOf),
    loadMuscleFreshnessOverrides(athleteId),
  ]);
  return applyFreshnessOverrides(computed, overrides);
}

const MUSCLE_FR: Record<Muscle, string> = {
  abs: 'abdominaux',
  pectorals: 'pectoraux',
  biceps: 'biceps',
  glutes: 'fessiers',
  delts: 'épaules',
  triceps: 'triceps',
  lats: 'grands dorsaux',
  calves: 'mollets',
  quads: 'quadriceps',
  forearms: 'avant-bras',
  hamstrings: 'ischio-jambiers',
  spine: 'lombaires',
  traps: 'trapèzes',
  adductors: 'adducteurs',
  abductors: 'abducteurs',
  'upper back': 'haut du dos',
};

/**
 * The plan's reading of tired muscles: the ones below « recovered », and the rule. Empty when
 * every muscle is fresh or still calibrating — a week is then written as before.
 */
export function formatMuscleFreshnessBlock(muscles: readonly MuscleFreshness[]): string {
  const tired = muscles
    .filter((entry) => entry.state === 'fatigued' || entry.state === 'exhausted')
    .sort((a, b) => a.freshnessPct - b.freshnessPct);
  if (tired.length === 0) {
    return '';
  }
  const lines = tired.map(
    (entry) =>
      `- ${MUSCLE_FR[entry.muscle]} : ${entry.freshnessPct} %${entry.overriddenAt ? " (dit par l'athlète)" : ''}`,
  );
  return `\n\n## Fraîcheur musculaire (aujourd'hui)
${lines.join('\n')}
Dans les 48 h, aucune séance de renfo lourde ne cible ces muscles : allège-la (volume −30 à −50 %, pas de charge maximale) ou travaille d'autres groupes. Sous 40 %, pas d'intensité sur les sports qui les chargent le premier jour.`;
}

/** Empty on any failure: a week must still be written when freshness cannot be read. */
export async function loadMuscleFreshnessBlock(athleteId: string, now: Date): Promise<string> {
  try {
    return formatMuscleFreshnessBlock(await loadMuscleFreshnessForAthlete(athleteId, now));
  } catch (error) {
    console.error('[muscle-freshness] block', { hasError: Boolean(error) });
    return '';
  }
}
