import type { SessionIntensity } from '@prisma/client';
import type { SessionAnalysis } from '@sharpit/app/lib/validators/coach';
import type { BikeWorkSummary } from '@sharpit/server/lib/coach/plan/bike-work-blocks';
import type { StrengthCompliance } from '@sharpit/server/lib/planned-session/strength/strength-compliance';

/**
 * A session's compliance with its plan, computed with plain arithmetic — no model (ADR-173).
 * It is what a session known from Strava alone gets: Strava's API terms keep its data, and
 * anything derived from it, out of every AI system (ADR-126), and a sum is not one.
 *
 * Three readings, each 0-100: the duration against the planned one, the work done in the target
 * against the prescribed work, and the intensity against the target. Pure: figures in, the same
 * `SessionAnalysis` the coach writes out.
 */

export type ComputedComplianceInput = SessionDurations & {
  intensity: SessionIntensity | null;
  /** Normalized (else average) power over FTP, in percent; null without power or FTP. */
  intensityPct: number | null;
  /** Work blocks found in the power series of a structured bike session. */
  work: BikeWorkSummary | null;
  locale: 'fr' | 'en';
  /** Why no model read it: Strava's terms (ADR-126), or no Pro / no AI consent (ADR-196). */
  origin: ComputedOrigin;
};

export type ComputedOrigin = 'strava' | 'no-model';

/** Off the plan by this share of the duration, the session reads shorter or longer. */
export const DURATION_VERDICT_RATIO = 0.15;
/** Points of FTP off the target before the session reads harder or easier. */
const INTENSITY_VERDICT_PTS = 5;
/** Score lost per percent of duration, and per point of FTP, off the plan. */
const DURATION_PENALTY = 1.5;
const INTENSITY_PENALTY = 4;

/** Where the whole session's intensity sits for each kind, in percent of FTP. */
const INTENSITY_BAND: Partial<Record<SessionIntensity, [number, number]>> = {
  RECOVERY: [0, 60],
  ENDURANCE: [55, 78],
  TEMPO: [76, 90],
  THRESHOLD: [85, 105],
};

export type Reading = {
  score: number;
  /** Signed gap: percent of duration, or points of FTP. */ gap: number;
};

export function clampScore(value: number): number {
  return Math.max(0, Math.min(100, Math.round(value)));
}

export function ratioReading(actual: number, planned: number): Reading {
  const gap = (actual / planned - 1) * 100;
  return { score: clampScore(100 - Math.abs(gap) * DURATION_PENALTY), gap };
}

export type SessionDurations = {
  plannedDurationMin: number | null;
  actualDurationSec: number | null;
  /** Timed cool-down in the plan; its skipped minutes weigh less than the work's (ADR-191). */
  plannedCooldownSec?: number | null;
  /** Sprints are fully recovered from: more rest than planned is the session done well (ADR-234). */
  isSprint?: boolean;
};

/**
 * Share of a skipped cool-down that still counts as missing time. A cool-down helps little
 * with next-day recovery, so cutting it is a remark, not a session gone short (ADR-191).
 */
const COOLDOWN_SHORTFALL_WEIGHT = 1 / 3;

/** The session's length against the plan, a cut cool-down counted at a third. */
export function sessionDurationReading(durations: SessionDurations): Reading | null {
  const { plannedDurationMin, actualDurationSec, plannedCooldownSec } = durations;
  if (!plannedDurationMin || !actualDurationSec) {
    return null;
  }
  const plannedSec = plannedDurationMin * 60;
  if (durations.isSprint && actualDurationSec > plannedSec) {
    return { score: 100, gap: 0 };
  }
  const shortfall = Math.max(0, plannedSec - actualDurationSec);
  const forgiven = Math.min(shortfall, plannedCooldownSec ?? 0) * (1 - COOLDOWN_SHORTFALL_WEIGHT);
  return ratioReading(actualDurationSec + forgiven, plannedSec);
}

function workVolumeReading(work: BikeWorkSummary | null): Reading | null {
  return work?.plannedWorkMin ? ratioReading(work.totalWorkSec, work.plannedWorkMin * 60) : null;
}

/** Against the prescribed target when the work was found, else against the session's band. */
function intensityReading(input: ComputedComplianceInput): Reading | null {
  const { work, intensity, intensityPct } = input;
  if (work?.targetPctFtp && work.workAvgPctFtp) {
    const gap = work.workAvgPctFtp - work.targetPctFtp;
    return { score: clampScore(100 - Math.abs(gap) * INTENSITY_PENALTY), gap };
  }
  const band = intensity ? INTENSITY_BAND[intensity] : undefined;
  if (!band || intensityPct === null) {
    return null;
  }
  const gap = Math.max(0, intensityPct - band[1]) - Math.max(0, band[0] - intensityPct);
  return { score: clampScore(100 - Math.abs(gap) * INTENSITY_PENALTY), gap };
}

function verdictOf(
  duration: Reading | null,
  intensity: Reading | null,
): SessionAnalysis['verdict'] {
  if (duration && Math.abs(duration.gap) > DURATION_VERDICT_RATIO * 100) {
    return duration.gap < 0 ? 'SHORTER' : 'LONGER';
  }
  if (intensity && Math.abs(intensity.gap) > INTENSITY_VERDICT_PTS) {
    return intensity.gap > 0 ? 'HARDER' : 'EASIER';
  }
  return 'AS_PLANNED';
}

const signed = (value: number) => `${value > 0 ? '+' : ''}${Math.round(value)}`;
const minutes = (seconds: number) => Math.round(seconds / 60);

const COPY = {
  fr: {
    summary: {
      AS_PLANNED: 'Séance réalisée comme prévu.',
      SHORTER: 'Séance plus courte que prévu.',
      LONGER: 'Séance plus longue que prévu.',
      HARDER: 'Séance plus intense que prévu.',
      EASIER: 'Séance moins intense que prévu.',
      DIFFERENT: 'Séance différente du plan.',
    },
    duration: (done: number, planned: number, gap: number) =>
      `Durée : ${done} min pour ${planned} min prévues (${signed(gap)} %).`,
    work: (done: number, planned: number) =>
      `Travail dans la cible : ${done} min pour ${planned} min prévues.`,
    target: (done: number, target: number) =>
      `Intensité du travail : ${done} % de la FTP pour une cible à ${target} %.`,
    band: (done: number, low: number, high: number) =>
      `Intensité de la séance : ${done} % de la FTP, pour une plage prévue de ${low} à ${high} %.`,
    recommendation: {
      AS_PLANNED: 'Rien à corriger : garde ce cadre pour la prochaine.',
      SHORTER: 'Si le temps a manqué, dis-le à ton coach pour ajuster la semaine.',
      LONGER: 'Le volume en plus compte dans ta charge : surveille la récupération.',
      HARDER: "Reste dans la cible la prochaine fois : l'intensité en plus coûte en récupération.",
      EASIER: 'Vise la cible prescrite la prochaine fois, ou signale ta fatigue à ton coach.',
      DIFFERENT: 'Signale à ton coach ce qui a changé.',
    },
    origin: {
      strava:
        'Note calculée sur tes chiffres, sans lecture du coach : la séance vient de Strava seul.',
      'no-model': 'Note calculée sur tes chiffres, sans lecture du coach.',
    },
    strength: {
      exercises: (matched: number, prescribed: number) =>
        `Exercices faits : ${matched} sur ${prescribed} prévus.`,
      missing: (names: string) => `Non faits : ${names}.`,
      extra: (names: string) => `En plus du plan : ${names}.`,
      volume: (pct: number) => `Volume des exercices faits : ${pct} % du prescrit.`,
    },
  },
  en: {
    summary: {
      AS_PLANNED: 'Session done as planned.',
      SHORTER: 'Session shorter than planned.',
      LONGER: 'Session longer than planned.',
      HARDER: 'Session harder than planned.',
      EASIER: 'Session easier than planned.',
      DIFFERENT: 'Session different from the plan.',
    },
    duration: (done: number, planned: number, gap: number) =>
      `Duration: ${done} min for ${planned} min planned (${signed(gap)}%).`,
    work: (done: number, planned: number) =>
      `Work in the target: ${done} min for ${planned} min planned.`,
    target: (done: number, target: number) =>
      `Work intensity: ${done}% of FTP for a target of ${target}%.`,
    band: (done: number, low: number, high: number) =>
      `Session intensity: ${done}% of FTP, for a planned range of ${low} to ${high}%.`,
    recommendation: {
      AS_PLANNED: 'Nothing to correct: keep this frame for the next one.',
      SHORTER: 'If time ran short, tell your coach so the week can be adjusted.',
      LONGER: 'The extra volume counts in your load: watch your recovery.',
      HARDER: 'Stay in the target next time: the extra intensity costs recovery.',
      EASIER: 'Aim for the prescribed target next time, or tell your coach you are tired.',
      DIFFERENT: 'Tell your coach what changed.',
    },
    origin: {
      strava:
        'Score computed from your figures, not read by the coach: the session comes from Strava alone.',
      'no-model': 'Score computed from your figures, not read by the coach.',
    },
    strength: {
      exercises: (matched: number, prescribed: number) =>
        `Exercises done: ${matched} of ${prescribed} planned.`,
      missing: (names: string) => `Not done: ${names}.`,
      extra: (names: string) => `On top of the plan: ${names}.`,
      volume: (pct: number) => `Volume of the exercises done: ${pct}% of the prescription.`,
    },
  },
} as const;

/** The intensity line: the work against its target when found, else the session against its band. */
function intensityLine(input: ComputedComplianceInput): string | null {
  const copy = COPY[input.locale];
  const { work, intensity, intensityPct } = input;
  if (work?.targetPctFtp && work.workAvgPctFtp) {
    return copy.target(work.workAvgPctFtp, work.targetPctFtp);
  }
  const band = intensity ? INTENSITY_BAND[intensity] : undefined;
  return band && intensityPct !== null
    ? copy.band(Math.round(intensityPct), band[0], band[1])
    : null;
}

function remarksOf(input: ComputedComplianceInput, duration: Reading | null): string[] {
  const copy = COPY[input.locale];
  const { work } = input;
  return [
    duration && input.plannedDurationMin && input.actualDurationSec
      ? copy.duration(minutes(input.actualDurationSec), input.plannedDurationMin, duration.gap)
      : null,
    work?.plannedWorkMin ? copy.work(minutes(work.totalWorkSec), work.plannedWorkMin) : null,
    intensityLine(input),
    copy.origin[input.origin],
  ].filter((line): line is string => line !== null);
}

/** The computed reading; null when the plan gives nothing to measure the session against. */
export function computeSessionCompliance(input: ComputedComplianceInput): SessionAnalysis | null {
  const duration = sessionDurationReading(input);
  const readings = [duration, workVolumeReading(input.work), intensityReading(input)].filter(
    (reading): reading is Reading => reading !== null,
  );
  if (readings.length === 0) {
    return null;
  }
  const verdict = verdictOf(duration, intensityReading(input));
  const copy = COPY[input.locale];
  return {
    complianceScore: clampScore(
      readings.reduce((sum, reading) => sum + reading.score, 0) / readings.length,
    ),
    verdict,
    summary: copy.summary[verdict],
    remarks: remarksOf(input, duration),
    recommendation: copy.recommendation[verdict],
  } as SessionAnalysis;
}

/** Below this score a strength session reads as different from its plan. */
const STRENGTH_DIFFERENT_SCORE = 70;

/**
 * A strength session's computed reading, from the prescribed against the realized sets: never
 * shorter or longer, whose minutes say nothing of a strength session's work (ADR-196).
 */
export function computeStrengthReading(
  strength: StrengthCompliance,
  locale: 'fr' | 'en',
  origin: ComputedOrigin,
): SessionAnalysis {
  const copy = COPY[locale];
  const verdict = strength.score < STRENGTH_DIFFERENT_SCORE ? 'DIFFERENT' : 'AS_PLANNED';
  return {
    complianceScore: clampScore(strength.score),
    verdict,
    summary: copy.summary[verdict],
    remarks: [
      copy.strength.exercises(strength.matchedCount, strength.prescribedCount),
      strength.missing.length > 0 ? copy.strength.missing(strength.missing.join(', ')) : null,
      strength.extra.length > 0 ? copy.strength.extra(strength.extra.join(', ')) : null,
      strength.matchedCount > 0
        ? copy.strength.volume(Math.round(strength.volumeRatio * 100))
        : null,
      copy.origin[origin],
    ].filter((line): line is string => line !== null),
    recommendation: copy.recommendation[verdict],
  } as SessionAnalysis;
}
