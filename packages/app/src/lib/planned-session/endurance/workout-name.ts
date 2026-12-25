/**
 * The name a structured workout carries to the watch, written from its steps (ADR-185).
 *
 * Garmin names the activity « <ville> - <nom du workout> » and cuts it near 32 characters, and
 * already shows the sport: a free title such as « Natation Technique & Tempo (Alignement) » came
 * back as « Natation Technique & Tempo (Alig ». The work says what the session is — « Tempo
 * 50 min », « Seuil 3×10 min » — so the name is read off it, the same on every session.
 */
import type { SessionIntensity } from '@prisma/client';
import { isSet } from '@sharpit/shared/value';
import type {
  EnduranceDuration,
  EndurancePrescription,
  EnduranceStep,
} from '@sharpit/app/lib/planned-session/endurance/endurance-prescription';
import {
  endurancePlannedSeconds,
  isFastStep,
} from '@sharpit/app/lib/planned-session/endurance/endurance-prescription';
import { intensityFromTarget } from '@sharpit/app/lib/planned-session/endurance/endurance-targets';
import { intensityLabels } from '@sharpit/app/lib/planned-session/sessions';

/** What Garmin keeps of a name in the activity title, the town prefix aside. */
export const WORKOUT_NAME_MAX = 32;
/** An easy session this long reads as a long run. */
const LONG_RUN_SECONDS = 75 * 60;

export function formatClock(seconds: number): string {
  const minutes = Math.round(seconds / 60);
  if (minutes < 60) {
    return `${minutes} min`;
  }
  const rest = minutes % 60;
  return `${Math.floor(minutes / 60)}h${rest ? String(rest).padStart(2, '0') : ''}`;
}

function formatDuration(duration: EnduranceDuration): string | null {
  if (duration.type === 'time') {
    return duration.seconds < 60 ? `${duration.seconds} s` : formatClock(duration.seconds);
  }
  if (duration.type === 'distance') {
    return duration.meters >= 1000
      ? `${+(duration.meters / 1000).toFixed(1)} km`
      : `${duration.meters} m`;
  }
  return null;
}

type Work = { intensity: SessionIntensity; part: string };

function workOf(
  step: EnduranceStep,
  repeat: number,
  sport: EndurancePrescription['sport'],
  fallback: SessionIntensity | null,
): Work | null {
  const intensity = intensityFromTarget(sport, step.target) ?? fallback;
  const length = formatDuration(step.duration);
  if (step.kind !== 'interval' || !intensity || !length) {
    return null;
  }
  return { intensity, part: repeat > 1 ? `${repeat}×${length}` : length };
}

/** « Tempo 20 min + Seuil 3×5 min »; consecutive parts at one intensity share its label. */
function describeWork(work: Work[]): string {
  return work
    .map((w, i) =>
      i > 0 && work[i - 1]!.intensity === w.intensity
        ? w.part
        : `${intensityLabels[w.intensity]} ${w.part}`,
    )
    .join(' + ');
}

/** The easy session as a whole: its length is the whole of what it asks. */
function describeWhole(prescription: EndurancePrescription, intensity: SessionIntensity): string {
  const seconds = endurancePlannedSeconds(prescription);
  const label =
    intensity === 'ENDURANCE' && seconds >= LONG_RUN_SECONDS && prescription.sport === 'RUN'
      ? 'Sortie longue'
      : intensityLabels[intensity];
  return seconds > 0 ? `${label} ${formatClock(seconds)}` : label;
}

/** « Sprints 8×8 s »: no pace, no effort, only what is repeated (ADR-234). */
function describeSprints(prescription: EndurancePrescription): string {
  const sprints = prescription.blocks.find(
    (block) => block.kind === 'repeat' && block.steps.some(isFastStep),
  );
  const fast = sprints?.kind === 'repeat' ? sprints.steps.find(isFastStep) : undefined;
  return sprints?.kind === 'repeat' && fast
    ? `Sprints ${sprints.iterations}×${formatDuration(fast.duration)}`
    : 'Sprints';
}

export function workoutNameFromStructure(
  prescription: EndurancePrescription,
  intensity: SessionIntensity | null,
): string | null {
  if (prescription.focus === 'SPRINT') {
    return describeSprints(prescription);
  }
  const work = prescription.blocks.flatMap((block) =>
    (block.kind === 'step' ? [block.step] : block.steps)
      .map((step) =>
        workOf(step, block.kind === 'repeat' ? block.iterations : 1, prescription.sport, intensity),
      )
      .filter((w): w is Work => w !== null),
  );
  const isEasy = (i: SessionIntensity | null) => i === 'RECOVERY' || i === 'ENDURANCE';
  const hard = work.filter((w) => !isEasy(w.intensity));
  // An easy session is named whole: strides in a footing are not what it is about.
  if (isEasy(intensity) || hard.length === 0) {
    return isSet(intensity) ? describeWhole(prescription, intensity) : null;
  }
  const name = describeWork(hard);
  // Too long for the watch: the first block says what the session is about.
  return name.length <= WORKOUT_NAME_MAX ? name : describeWork(hard.slice(0, 1));
}
