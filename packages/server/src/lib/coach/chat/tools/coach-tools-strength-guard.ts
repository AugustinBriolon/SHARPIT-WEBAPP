import type { UIMessage } from 'ai';
import { normalizeAthleteEquipment } from '@sharpit/app/lib/equipment/parse';
import { strengthGearOf } from '@sharpit/app/lib/exercises/library';
import { fitStrengthPrescription } from '@sharpit/app/lib/planned-session/strength/fit-strength-prescription';
import {
  parseStrengthPrescription,
  type CoachStrengthPrescription,
} from '@sharpit/app/lib/planned-session/strength/strength-prescription';
import { getAthleteProfile, getPlannedSessionById } from '@sharpit/server/lib/queries';

/**
 * Holds what the coach prescribes to the exercise library and the athlete's gear (ADR-252). The
 * prompt gives the list; this is what makes it hold. `sessionId`: the session being changed.
 */
async function fitCoachStrength(
  athleteId: string,
  prescription: CoachStrengthPrescription,
  sessionId?: string,
) {
  const [profile, existing] = await Promise.all([
    getAthleteProfile(athleteId),
    sessionId ? getPlannedSessionById(athleteId, sessionId) : null,
  ]);
  return fitStrengthPrescription(
    prescription,
    strengthGearOf(normalizeAthleteEquipment(profile?.equipment ?? null)),
    parseStrengthPrescription(existing?.strengthPrescription),
  );
}

type Refusal = { ok: false; error: string };

/** The input with its strength session fitted, or the refusal to hand back to the coach. */
export async function withFittedStrength<TInput extends StrengthInput>(
  athleteId: string,
  input: TInput,
): Promise<{ input: TInput } | { refusal: Refusal }> {
  if (!input.strengthPrescription) {
    return { input };
  }
  const fitted = await fitCoachStrength(athleteId, input.strengthPrescription, input.id);
  return 'error' in fitted
    ? { refusal: { ok: false, error: fitted.error } }
    : { input: { ...input, strengthPrescription: fitted.prescription } };
}

/** What the athlete wrote says they train in a gym: only then may a session open its machines. */
export function saysGym(messages: ReadonlyArray<Pick<UIMessage, 'role' | 'parts'>>): boolean {
  return messages
    .filter(({ role }) => role === 'user')
    .flatMap(({ parts }) => parts)
    .some((part) => part.type === 'text' && /\b(salle|gym|fitness)\b/i.test(part.text));
}

type StrengthInput = { id?: string; strengthPrescription?: CoachStrengthPrescription };

/**
 * The call as the athlete's card and the tool read it: library names, whatever the model added
 * around them (it once wrote « Pompe piquée漫 »), and the gym only when the athlete said it. A
 * session that cannot be saved is left as written, for the tool to refuse.
 */
export function refineStrengthInput(athleteId: string, isAtGym: boolean) {
  return async <TInput extends StrengthInput>(input: TInput): Promise<TInput> => {
    const { strengthPrescription } = input;
    if (!strengthPrescription) {
      return input;
    }
    const said = {
      ...input,
      strengthPrescription: {
        ...strengthPrescription,
        atGym: isAtGym && strengthPrescription.atGym === true,
      },
    };
    const fitted = await withFittedStrength(athleteId, said);
    return 'refusal' in fitted ? said : fitted.input;
  };
}

/**
 * A session to refuse is refused at once, for the coach to correct: the athlete is only asked to
 * approve what can be saved.
 */
export function strengthSessionApproval(athleteId: string) {
  return async (input: StrengthInput) =>
    'refusal' in (await withFittedStrength(athleteId, input))
      ? ('not-applicable' as const)
      : ('user-approval' as const);
}
