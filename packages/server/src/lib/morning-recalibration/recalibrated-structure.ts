import type { ActivityType, SessionIntensity } from '@prisma/client';
import { formatEndurancePrescriptionSummary } from '@sharpit/app/lib/planned-session/endurance/coach-endurance-prescription';
import {
  enduranceSportFromActivityType,
  parseEndurancePrescription,
  singleStepPrescription,
  type EndurancePrescription,
  type EnduranceSport,
} from '@sharpit/app/lib/planned-session/endurance/endurance-prescription';
import {
  defaultTargetForIntensity,
  type AthleteThresholds,
} from '@sharpit/app/lib/planned-session/endurance/endurance-targets';
import {
  enduranceDose,
  isHardIntensity,
} from '@sharpit/app/lib/planned-session/endurance/session-dose';
import {
  impliedPrescription,
  rewriteEndurance,
} from '@sharpit/app/lib/planned-session/endurance/session-rewrite';
import { coherentTitle } from '@sharpit/app/lib/planned-session/endurance/session-coherence';
import {
  renameIntensityInText,
  retargetStrengthPrescription,
} from '@sharpit/app/lib/planned-session/intensity-retarget';
import {
  parseStrengthPrescription,
  type StrengthPrescription,
} from '@sharpit/app/lib/planned-session/strength/strength-prescription';

export type RecalibratedStructure = {
  /** Undefined: leave the steps; null: drop them, the session is then derived from its length. */
  endurancePrescription?: EndurancePrescription | null;
  /** Undefined: leave the sets. */
  strengthPrescription?: StrengthPrescription;
  description?: string;
  /** The load the rewritten steps ask, scaled from the one it had. Undefined: leave it. */
  load?: number;
  /** Undefined: leave the title — it names no intensity, or the intensity did not move. */
  title?: string;
};

/**
 * What a change of intensity or length writes besides the duration, intensity and load — the
 * session itself, not only its label.
 *
 * The steps are the session (ADR-017): a run lightened from 80 to 60 minutes whose steps still
 * add up to 80 is not lightened at all, on the screen nor on the watch. So the steps follow the
 * new length and intensity, and the description is written again from them: an easy outing moved
 * to tempo holds tempo blocks, a hard one made easy loses them (ADR-200). Steps that cannot
 * follow are dropped, and the session reads as derived from its length. A strength session's sets and loads follow the
 * intensity. A title or free text naming the old intensity names the new one.
 */
export function recalibratedStructure(input: {
  type: string;
  endurancePrescription: unknown;
  strengthPrescription?: unknown;
  durationMin: number | null;
  fromIntensity?: SessionIntensity | null;
  intensity: SessionIntensity | null;
  title?: string | null;
  toDescription: string | null | undefined;
  /** Given, it follows the rewritten steps. */
  load?: number | null;
  thresholds?: AthleteThresholds | null;
}): RecalibratedStructure {
  const renamedTitle = coherentEnduranceTitle(
    renameIntensityInText(input.title ?? null, input.fromIntensity ?? null, input.intensity),
    input.type,
    input.intensity,
  );
  const title = renamedTitle !== (input.title ?? null) ? (renamedTitle ?? undefined) : undefined;
  return { ...structureFor(input), ...(title === undefined ? {} : { title }) };
}

/**
 * A renamed title can still name the other side of the easy/hard line with a word the rename does
 * not know (« Vélo Fondamental » pushed to tempo): it then gives way as ADR-184 says.
 */
function coherentEnduranceTitle(
  title: string | null,
  type: string,
  intensity: SessionIntensity | null,
): string | null {
  return title && enduranceSportFromActivityType(type)
    ? coherentTitle(title, type as ActivityType, intensity)
    : title;
}

/**
 * An easy session with no steps, pushed to a hard one, is read as the steps it stands for: blocks
 * need somewhere to go. Any other is left to be derived from its length.
 */
function impliedSteps(
  sport: EnduranceSport,
  input: Parameters<typeof recalibratedStructure>[0],
): EndurancePrescription | null {
  const { durationMin, fromIntensity, intensity } = input;
  return durationMin &&
    fromIntensity &&
    !isHardIntensity(fromIntensity) &&
    isHardIntensity(intensity)
    ? impliedPrescription(sport, durationMin, fromIntensity)
    : null;
}

function structureFor(input: Parameters<typeof recalibratedStructure>[0]): RecalibratedStructure {
  const prose =
    renameIntensityInText(
      input.toDescription ?? null,
      input.fromIntensity ?? null,
      input.intensity,
    ) ?? undefined;
  const sport = enduranceSportFromActivityType(input.type);
  if (!sport) {
    return strengthStructure(input, prose);
  }
  const stored =
    parseEndurancePrescription(input.endurancePrescription) ?? impliedSteps(sport, input);
  if (!stored || input.durationMin === null || input.durationMin <= 0) {
    return { description: prose };
  }

  const rewritten = rewriteEndurance({
    prescription: { ...stored, sport },
    durationMin: input.durationMin,
    from: input.fromIntensity ?? null,
    to: input.intensity,
    thresholds: input.thresholds,
  });
  if (rewritten) {
    return {
      endurancePrescription: rewritten,
      description: formatEndurancePrescriptionSummary(rewritten),
      ...scaledLoad(input, { ...stored, sport }, rewritten),
    };
  }

  const derived = singleStepPrescription({
    sport,
    durationMin: input.durationMin,
    target: defaultTargetForIntensity(sport, input.intensity).target,
  });
  return { endurancePrescription: null, description: formatEndurancePrescriptionSummary(derived) };
}

function scaledLoad(
  input: Parameters<typeof recalibratedStructure>[0],
  before: EndurancePrescription,
  after: EndurancePrescription,
): Pick<RecalibratedStructure, 'load'> {
  const { load, thresholds, fromIntensity = null, intensity } = input;
  const from = enduranceDose({ prescription: before, intensity: fromIntensity, thresholds }).stress;
  const to = enduranceDose({ prescription: after, intensity, thresholds }).stress;
  return load && from > 0 ? { load: Math.round(load * (to / from)) } : {};
}

function strengthStructure(
  input: Parameters<typeof recalibratedStructure>[0],
  prose: string | undefined,
): RecalibratedStructure {
  const stored = parseStrengthPrescription(input.strengthPrescription);
  const retargeted = stored
    ? retargetStrengthPrescription({
        prescription: stored,
        from: input.fromIntensity ?? null,
        to: input.intensity,
      })
    : null;
  return retargeted
    ? { strengthPrescription: retargeted, description: prose }
    : { description: prose };
}
