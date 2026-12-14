/**
 * The guide on the steps around the work (ADR-191).
 *
 * A warm-up, a recovery or a cool-down carries no target (ADR-020): the watch would show a
 * band nobody needs to hold, and alert on it. It still deserves guidance, because an athlete
 * who asked to be coached wants to know how easy "easy" is. The guide is a ceiling and a
 * feel, never a band:
 *
 * - the ceiling is the only bound that matters on easy work. Too slow is harmless; too fast
 *   spends what the main set needs (warm-up) or delays recovery (between reps, after).
 * - the feel (Borg CR-10) is the primary cue, because pace and power at low intensity drift
 *   with terrain, heat and fatigue, while perceived effort tracks the internal load.
 *
 * The guide is shown, sent to the watch as text, and handed to the analysis, but it is never
 * a target: the watch does not alert on it, and the score does not punish a slower edge.
 *
 * Pure: no I/O.
 */
import type { SessionIntensity } from '@prisma/client';
import type {
  EnduranceDuration,
  EnduranceSport,
  EnduranceStepKind,
} from '@sharpit/app/lib/planned-session/endurance/endurance-prescription';
import {
  defaultTargetForIntensity,
  formatPace,
  resolveEnduranceTarget,
  type AthleteThresholds,
  type ResolvedTarget,
} from '@sharpit/app/lib/planned-session/endurance/endurance-targets';

export type StepGuide = {
  /** "max 5:38/km", "max 123 W"; null when the athlete has no threshold to derive it from. */
  ceiling: string | null;
  /** "RPE 2–4 · monte progressivement": always present, the cue that works without a sensor. */
  feel: string;
};

/**
 * Below this, a warm-up step is a stride or a build, not easy running: it gets a feel and no
 * ceiling. Potentiation strides are 20–30 s (ADR-115), pool builds 25 m.
 */
const STRIDE_MAX_SECONDS = 60;
const STRIDE_MAX_METERS = 50;

/** Where each edge tops out: a warm-up may reach endurance, the rest stays at recovery. */
const CEILING_INTENSITY: Partial<Record<EnduranceStepKind, SessionIntensity>> = {
  warmup: 'ENDURANCE',
  recovery: 'RECOVERY',
  cooldown: 'RECOVERY',
};

const FEEL: Partial<Record<EnduranceStepKind, string>> = {
  warmup: 'RPE 2–4 · monte progressivement',
  recovery: 'RPE 1–2 · garde le mouvement',
  cooldown: 'RPE 1–2 · laisse redescendre le cardio',
};
const STRIDE_FEEL = 'RPE 7–8 · vite et relâché, jamais à fond';

function isStride(duration: EnduranceDuration): boolean {
  if (duration.type === 'time') {
    return duration.seconds <= STRIDE_MAX_SECONDS;
  }
  return duration.type === 'distance' && duration.meters <= STRIDE_MAX_METERS;
}

/** The fast side of a resolved band, as the one bound an easy step should respect. */
function formatCeiling(resolved: ResolvedTarget): string | null {
  if (resolved.metric === 'pace') {
    return `max ${formatPace(resolved.paceSecFast)}/${resolved.paceUnit}`;
  }
  if (resolved.metric === 'power') {
    return `max ${resolved.wattsMax} W`;
  }
  return null;
}

function ceilingFor(
  intensity: SessionIntensity,
  sport: EnduranceSport,
  thresholds: AthleteThresholds,
): string | null {
  const { target } = defaultTargetForIntensity(sport, intensity);
  return formatCeiling(resolveEnduranceTarget(target, thresholds, sport).resolved);
}

/**
 * The guide for one step, or null when the step is the work (it carries a target) or a rest
 * (standing still needs no cue).
 */
export function stepGuide(
  step: { kind: EnduranceStepKind; duration: EnduranceDuration },
  sport: EnduranceSport,
  thresholds: AthleteThresholds,
): StepGuide | null {
  if (step.kind === 'warmup' && isStride(step.duration)) {
    return { ceiling: null, feel: STRIDE_FEEL };
  }
  // Swim bands sit within a few seconds of CSS: the top of endurance is too close to threshold
  // for a warm-up, so the water's warm-up stays at recovery.
  const intensity =
    sport === 'SWIM' && step.kind === 'warmup' ? 'RECOVERY' : CEILING_INTENSITY[step.kind];
  const feel = FEEL[step.kind];
  if (!intensity || !feel) {
    return null;
  }
  return { ceiling: ceilingFor(intensity, sport, thresholds), feel };
}

/** One line for a surface that has room for text only: the watch, the analysis prompt. */
export function formatStepGuide(guide: StepGuide): string {
  return guide.ceiling ? `repère ${guide.ceiling}, au ressenti (${guide.feel})` : guide.feel;
}
