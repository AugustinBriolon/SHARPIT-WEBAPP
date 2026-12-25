/**
 * A planned session says its intensity four times: the title, the session's intensity, the work
 * steps' band and the steps' notes. The coach writes them separately, so they can disagree — a
 * « Sortie longue » at TEMPO whose 50 min tempo step says « reste bien en zone 2 ». The athlete
 * then follows the band on the watch and is judged against the words (ADR-184).
 *
 * The band is what reaches the watch (ADR-017), so it wins: the other three are brought in line
 * with it. Only a disagreement across the easy/hard line counts — « tempo seuil » is a nuance,
 * « tempo fondamentale » is a contradiction.
 */
import type { ActivityType, SessionIntensity } from '@prisma/client';
import { activityTypeLabels } from '@sharpit/app/lib/format';
import { intensityLabels } from '@sharpit/app/lib/planned-session/sessions';
import type { EndurancePrescription } from '@sharpit/app/lib/planned-session/endurance/endurance-prescription';
import { intensityFromTarget } from '@sharpit/app/lib/planned-session/endurance/endurance-targets';

type Side = 'easy' | 'hard';

const sideOf = (intensity: SessionIntensity): Side =>
  intensity === 'RECOVERY' || intensity === 'ENDURANCE' ? 'easy' : 'hard';

/** Words that name an intensity, in the copy the coach writes (French, some English). */
const NAMED_SIDES: Array<[RegExp, Side]> = [
  [/\b(?:zone|z)\s?[12]\b/i, 'easy'],
  [/\bendurance\b/i, 'easy'],
  [/\bfondamental/i, 'easy'],
  [/\bfooting\b/i, 'easy'],
  [/\br[ée]cup/i, 'easy'],
  [/\baisance respiratoire\b/i, 'easy'],
  [/\b(?:recovery|easy)\b/i, 'easy'],
  [/\b(?:zone|z)\s?[345]\b/i, 'hard'],
  [/\btempo\b/i, 'hard'],
  [/\b(?:seuil|threshold)\b/i, 'hard'],
  [/\b(?:vma|vo2)/i, 'hard'],
  [/\bfractionn/i, 'hard'],
  [/\bsprints?\b/i, 'hard'],
];

/** True when the text names an intensity on the other side of the line from this one. */
export function contradictsIntensity(text: string, intensity: SessionIntensity): boolean {
  const opposite: Side = sideOf(intensity) === 'easy' ? 'hard' : 'easy';
  return NAMED_SIDES.some(([pattern, side]) => side === opposite && pattern.test(text));
}

/**
 * The session's intensity, as its work steps hold it. Changed only when every guided work step
 * resolves to one intensity on the other side of the line: a footing with strides keeps its own.
 */
export function coherentSessionIntensity(
  prescription: EndurancePrescription,
  intensity: SessionIntensity | null,
): SessionIntensity | null {
  if (!intensity) {
    return intensity;
  }
  const work = new Set(
    prescription.blocks
      .flatMap((block) => (block.kind === 'step' ? [block.step] : block.steps))
      .filter((step) => step.kind === 'interval')
      .map((step) => intensityFromTarget(prescription.sport, step.target))
      .filter((held): held is SessionIntensity => held !== null),
  );
  const [only] = work;
  return work.size === 1 && only && sideOf(only) !== sideOf(intensity) ? only : intensity;
}

/** A title naming the opposite intensity gives way to the plain « Sport · Intensité ». */
export function coherentTitle(
  title: string,
  type: ActivityType,
  intensity: SessionIntensity | null,
): string {
  return intensity && contradictsIntensity(title, intensity)
    ? `${activityTypeLabels[type]} · ${intensityLabels[intensity]}`
    : title;
}
