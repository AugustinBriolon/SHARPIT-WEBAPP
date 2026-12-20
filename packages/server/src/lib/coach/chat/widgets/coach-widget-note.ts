/**
 * How the coach is told of a card the server laid (ADR-220). The note rides in the conversation,
 * never in the system prompt: the prompt's prefix stays the same from one turn to the next, so the
 * provider's cache keeps serving it.
 */
import type { ModelMessage } from 'ai';
import {
  COACH_DATA_CARD_SCHEMA_VERSION,
  coachDataCardSchema,
  type CoachDataCardKind,
  type CoachDataCardPart,
} from '@sharpit/app/lib/coach/chat/cards/coach-data-cards';

/** The read tools that draw a card: on a turn whose card is laid, their own card is not shown. */
export const COACH_CARD_TOOLS = [
  'explainDayScores',
  'explainTargetBand',
  'compareSleepVsReadiness',
] as const;

const CARD_NAMES: Record<CoachDataCardKind, string> = {
  dayScores: 'Scores du jour',
  targetBand: "Cible d'effort",
  sleepVsReadiness: 'Sommeil et forme',
  nutritionDay: 'Nutrition du jour',
  trainingLoad: "Charge d'entraînement",
  weekAhead: 'Les 7 prochains jours',
};

/** What the model reads under the athlete's question on the turn the card is laid. */
export function laidCardNote(part: CoachDataCardPart): string {
  return [
    `[Note de l'app, que l'athlète ne voit pas] L'app affiche déjà, au-dessus de ta réponse, la carte « ${CARD_NAMES[part.card.kind]} » avec exactement ces données :`,
    '',
    part.markdown,
    '',
    `Réponds à sa question en 1 à 3 phrases : ce que ces valeurs changent pour lui, et quoi faire. Ne recopie pas la carte (ni liste ni tableau de ses valeurs) et cite au plus deux de ses chiffres. N'appelle pas ${COACH_CARD_TOOLS.join(', ')} : la carte est déjà là.`,
  ].join('\n');
}

/** The same conversation, the note added under the athlete's last message. */
export function withLaidCardNote(messages: ModelMessage[], note: string): ModelMessage[] {
  const index = messages.findLastIndex((message) => message.role === 'user');
  const last = messages[index];
  if (last?.role !== 'user') {
    return messages;
  }
  const content =
    typeof last.content === 'string'
      ? [{ type: 'text' as const, text: last.content }]
      : last.content;
  return messages.with(index, { ...last, content: [...content, { type: 'text', text: note }] });
}

/** A card laid on an earlier turn, as the coach reads it afterwards; undefined when unreadable. */
export function laidCardAsText(data: unknown): string | undefined {
  const part = data as Partial<CoachDataCardPart> | null;
  if (
    part?.schemaVersion !== COACH_DATA_CARD_SCHEMA_VERSION ||
    typeof part.markdown !== 'string' ||
    !coachDataCardSchema.safeParse(part.card).success
  ) {
    return undefined;
  }
  return `Carte « ${CARD_NAMES[part.card!.kind]} » affichée à l'athlète avec cette réponse :\n${part.markdown}`;
}
