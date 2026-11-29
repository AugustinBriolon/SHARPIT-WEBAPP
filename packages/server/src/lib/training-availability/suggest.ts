import { generateText, Output } from 'ai';
import { z } from 'zod';
import {
  AVAILABILITY_SPORTS,
  DAY_LENGTHS,
  type TrainingAvailability,
} from '@sharpit/app/lib/training-availability/types';
import { COACH_STRUCTURED_MODEL, coachAnalysisGatewayOptions } from '@sharpit/server/lib/ai';
import { ATHLETE_TEXT_RULE, athleteText } from '@sharpit/server/lib/ai/athlete-text';
import { recordAiUsage } from '@sharpit/server/lib/ai/usage';
import { normalizeTrainingAvailability } from '@sharpit/server/lib/training-availability/parse';

const clock = z.string().nullable().describe("Heure 'HH:mm', ou null si l'athlète n'en dit rien.");

/** What the model may say. Days as a list, not a record: dynamic keys break structured output. */
export const availabilityExtractionSchema = z.object({
  earliestStart: clock.describe("Pas de séance avant cette heure 'HH:mm' ; null si non dit."),
  latestEnd: clock.describe("Pas de séance après cette heure 'HH:mm' ; null si non dit."),
  days: z
    .array(
      z.object({
        weekday: z.number().int().min(0).max(6).describe('0 = dimanche, 1 = lundi … 6 = samedi.'),
        slots: z
          .array(z.object({ start: z.string(), end: z.string() }))
          .describe("Créneaux préférés 'HH:mm'."),
        length: z
          .enum(DAY_LENGTHS)
          .nullable()
          .describe('long : séances longues ; short : courtes seulement.'),
        sports: z.array(z.enum(AVAILABILITY_SPORTS)).describe('Sports à privilégier ce jour.'),
      }),
    )
    .describe('Seulement les jours dont l’athlète dit quelque chose.'),
  minHoursBetweenSessions: z
    .number()
    .int()
    .nullable()
    .describe('Écart minimal en heures entre deux séances du même jour.'),
  gymAccess: z.boolean().nullable().describe('Accès à une salle de sport (poids, machines).'),
  minGymStrengthPerWeek: z
    .number()
    .int()
    .nullable()
    .describe('Séances de force à la salle voulues par semaine, au moins.'),
});
export type AvailabilityExtraction = z.infer<typeof availabilityExtractionSchema>;

const SYSTEM = [
  "Tu lis ce que l'athlète a écrit de son emploi du temps et de ses habitudes d'entraînement, et tu le ranges dans la structure demandée.",
  "N'invente rien : un champ dont le texte ne dit rien reste null (ou une liste vide).",
  '« Plusieurs heures » entre deux séances vaut 4. « Le soir après le travail » ne fixe pas d’heure.',
  ATHLETE_TEXT_RULE,
].join('\n');

/** The athlete's words as prompt lines, each a quoted datum (`athleteText` caps one at 1 000 characters). */
export function extractionPrompt(profileContext: string, notes: readonly string[]): string {
  const sentences = profileContext
    .split(/(?<=[.!?])\s+|\n+/)
    .map((sentence) => sentence.trim())
    .filter(Boolean);
  return [
    '## Ce que l’athlète a écrit de lui',
    ...sentences.map(athleteText),
    ...(notes.length > 0 ? ['## Ses notes au coach', ...notes.map(athleteText)] : []),
  ].join('\n');
}

/** The model's answer over what is stored: a field it read replaces, one it did not keeps. */
export function mergeExtraction(
  stored: TrainingAvailability,
  extracted: AvailabilityExtraction,
): TrainingAvailability {
  const days = Object.fromEntries(
    extracted.days.map(({ weekday, slots, length, sports }) => [
      `${weekday}`,
      { slots, ...(length ? { length } : {}), sports },
    ]),
  );
  return normalizeTrainingAvailability({
    ...stored,
    ...(extracted.earliestStart ? { earliestStart: extracted.earliestStart } : {}),
    ...(extracted.latestEnd ? { latestEnd: extracted.latestEnd } : {}),
    ...(extracted.days.length > 0 ? { days: { ...stored.days, ...days } } : {}),
    ...(extracted.minHoursBetweenSessions
      ? { minHoursBetweenSessions: extracted.minHoursBetweenSessions }
      : {}),
    ...(extracted.gymAccess !== null ? { gymAccess: extracted.gymAccess } : {}),
    ...(extracted.minGymStrengthPerWeek
      ? { minGymStrengthPerWeek: extracted.minGymStrengthPerWeek }
      : {}),
  });
}

/**
 * Reads the structured week out of what the coach already knows (ADR-152): the profile text and
 * the durable notes. A proposal only — the athlete checks it and saves it from the page.
 */
export async function suggestAvailability(
  athleteId: string,
  stored: TrainingAvailability,
  profileContext: string,
  notes: readonly string[],
): Promise<TrainingAvailability | null> {
  const { output, usage } = await generateText({
    model: COACH_STRUCTURED_MODEL,
    output: Output.object({ schema: availabilityExtractionSchema }),
    system: SYSTEM,
    prompt: extractionPrompt(profileContext, notes),
    providerOptions: coachAnalysisGatewayOptions,
  });
  void recordAiUsage(athleteId, 'coach', { ...usage, model: COACH_STRUCTURED_MODEL });
  return output ? mergeExtraction(stored, output) : null;
}
