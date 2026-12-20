/**
 * The data card of a coach turn, decided before the model runs (ADR-220): the server lays it above
 * the answer and the model only comments it.
 */
import type { CoachDataCardKind } from '@sharpit/app/lib/coach/chat/cards/coach-data-cards';
import { widgetForQuestion } from '@sharpit/server/lib/coach/chat/widgets/coach-widget-question';

/**
 * A photo is answered by what it shows (a meal has its own card, ADR-219), and a client that
 * cannot draw a laid card is left to the model's card tools, as before.
 */
export function planCoachWidget(turn: {
  question: string;
  hasPhoto: boolean;
  /** The client said it draws `data-card` parts. */
  drawsLaidCards: boolean;
}): CoachDataCardKind | null {
  return turn.hasPhoto || !turn.drawsLaidCards ? null : widgetForQuestion(turn.question);
}
