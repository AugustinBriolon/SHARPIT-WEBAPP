/**
 * The card classifier (ADR-220): seven rows of weights, one per answer (six cards and « none »),
 * trained offline on questions a large model labelled (`train-coach-widget-model.ts`). Reading a
 * question is a few hundred additions: no token, no network, well under a millisecond.
 */
import type { CoachDataCardKind } from '@sharpit/app/lib/coach/chat/cards/coach-data-cards';
import {
  COACH_WIDGET_DIMENSIONS,
  coachWidgetFeatures,
} from '@sharpit/server/lib/coach/chat/widgets/coach-widget-features';

export const COACH_WIDGET_LABELS = [
  'none',
  'dayScores',
  'targetBand',
  'sleepVsReadiness',
  'trainingLoad',
  'nutritionDay',
  'weekAhead',
] as const;
export type CoachWidgetLabel = (typeof COACH_WIDGET_LABELS)[number];

/** The trained weights as stored: one signed byte per weight, `scale` turns it back. */
export type CoachWidgetModelFile = {
  version: 1;
  dimensions: number;
  labels: readonly string[];
  /** How sure the model must be of a card to lay it: below, the coach answers without one. */
  threshold: number;
  scale: number;
  bias: number[];
  /** Base64 of `labels.length × dimensions` signed bytes, row by row. */
  weights: string;
};

export type CoachWidgetModel = {
  threshold: number;
  scale: number;
  bias: readonly number[];
  weights: Int8Array;
};

export function readCoachWidgetModel(file: CoachWidgetModelFile): CoachWidgetModel {
  const weights = new Int8Array(Buffer.from(file.weights, 'base64'));
  if (
    file.dimensions !== COACH_WIDGET_DIMENSIONS ||
    file.labels.join() !== COACH_WIDGET_LABELS.join() ||
    weights.length !== COACH_WIDGET_LABELS.length * COACH_WIDGET_DIMENSIONS
  ) {
    throw new Error('coach widget model: the file does not match the code that reads it');
  }
  return { threshold: file.threshold, scale: file.scale, bias: file.bias, weights };
}

/** The answer the model leans to, and how sure it is (0–1). */
export function scoreCoachWidget(
  model: CoachWidgetModel,
  question: string,
): { label: CoachWidgetLabel; confidence: number } {
  const { slots, weight } = coachWidgetFeatures(question);
  const scores = COACH_WIDGET_LABELS.map((_, row) => {
    const offset = row * COACH_WIDGET_DIMENSIONS;
    let sum = 0;
    for (const index of slots) {
      sum += model.weights[offset + index]!;
    }
    return model.bias[row]! + sum * model.scale * weight;
  });
  const top = Math.max(...scores);
  const total = scores.reduce((acc, score) => acc + Math.exp(score - top), 0);
  return { label: COACH_WIDGET_LABELS[scores.indexOf(top)]!, confidence: 1 / total };
}

/** The card the model is sure of, or null. */
export function cardFromModel(model: CoachWidgetModel, question: string): CoachDataCardKind | null {
  const { label, confidence } = scoreCoachWidget(model, question);
  return label !== 'none' && confidence >= model.threshold ? label : null;
}
