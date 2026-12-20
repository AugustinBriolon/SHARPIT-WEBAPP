import { describe, expect, it } from 'vitest';
import type { CoachDataCard } from '@sharpit/app/lib/coach/chat/cards/coach-data-cards';
import { hasSomethingToShow } from './coach-widget-cards';

const day = (sessions: number) => ({
  trainingDayId: '2026-12-20',
  sessions: Array.from({ length: sessions }, () => ({
    title: 'Footing',
    type: 'RUN',
    durationMin: 40,
    intensity: null,
    completed: false,
  })),
});

const empty: CoachDataCard[] = [
  {
    kind: 'dayScores',
    trainingDayId: '2026-12-20',
    energyBank: null,
    stress: null,
    targetBand: null,
    readiness: null,
  },
  {
    kind: 'sleepVsReadiness',
    windowDays: 7,
    points: [{ trainingDayId: '2026-12-20', sleepMinutes: 420, readiness: null }],
  },
  {
    kind: 'nutritionDay',
    trainingDayId: '2026-12-20',
    calories: { consumed: 0, goal: null },
    protein: { consumed: 0, goal: null },
    carbohydrates: { consumed: 0, goal: null },
    fat: { consumed: 0, goal: null },
  },
  {
    kind: 'trainingLoad',
    trainingDayId: '2026-12-20',
    fitness: 3,
    fatigue: 5,
    form: -2,
    formSeries: [0, -1, -2],
    calibrating: true,
  },
  { kind: 'weekAhead', days: Array.from({ length: 7 }, () => day(0)) },
];

const worthShowing: CoachDataCard[] = [
  { ...(empty[0] as Extract<CoachDataCard, { kind: 'dayScores' }>), stress: 40 },
  {
    kind: 'sleepVsReadiness',
    windowDays: 7,
    points: [
      { trainingDayId: '2026-12-19', sleepMinutes: 420, readiness: 60 },
      { trainingDayId: '2026-12-20', sleepMinutes: 380, readiness: null },
    ],
  },
  {
    ...(empty[2] as Extract<CoachDataCard, { kind: 'nutritionDay' }>),
    calories: { consumed: 0, goal: 2300 },
  },
  {
    ...(empty[3] as Extract<CoachDataCard, { kind: 'trainingLoad' }>),
    formSeries: [0, -1, -2, -3, -4, -5, -6],
  },
  { kind: 'weekAhead', days: [day(1), ...Array.from({ length: 6 }, () => day(0))] },
  {
    kind: 'targetBand',
    trainingDayId: '2026-12-20',
    band: { low: 8, high: 12, status: null },
    readiness: null,
  },
];

describe('a card with nothing on it is not laid', () => {
  it.each(empty)('holds back an empty $kind card', (card) => {
    expect(hasSomethingToShow(card)).toBe(false);
  });

  it.each(worthShowing)('lays a $kind card that has something to show', (card) => {
    expect(hasSomethingToShow(card)).toBe(true);
  });
});
