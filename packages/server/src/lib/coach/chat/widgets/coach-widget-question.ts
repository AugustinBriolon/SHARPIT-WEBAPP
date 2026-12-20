/**
 * Which data card, if any, an athlete's question calls for — read from its words alone by the
 * card classifier, at no token (ADR-220).
 *
 * It abstains unless it is sure: a wrong card is worse than none, and on a question it leaves the
 * model can still call a card's tool. Measured on a blind-labelled set
 * (`coach-widget-question.eval.test.ts`).
 */
import type { CoachDataCardKind } from '@sharpit/app/lib/coach/chat/cards/coach-data-cards';
import {
  cardFromModel,
  readCoachWidgetModel,
  type CoachWidgetModelFile,
} from '@sharpit/server/lib/coach/chat/widgets/coach-widget-model';
import modelFile from './data/coach-widget-model.json';

const model = readCoachWidgetModel(modelFile as CoachWidgetModelFile);

export function widgetForQuestion(question: string): CoachDataCardKind | null {
  return question.trim() ? cardFromModel(model, question) : null;
}
