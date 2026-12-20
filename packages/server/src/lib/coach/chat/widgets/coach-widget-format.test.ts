import { describe, expect, it } from 'vitest';
import {
  formatNutritionDayMarkdown,
  formatTrainingLoadMarkdown,
  formatWeekAheadMarkdown,
} from './coach-widget-format';

describe('what the coach is told of a laid card', () => {
  it('says what is left of each goal, what is over, and a goal that is not set', () => {
    const text = formatNutritionDayMarkdown({
      kind: 'nutritionDay',
      trainingDayId: '2026-12-20',
      calories: { consumed: 1480, goal: 2350 },
      protein: { consumed: 150, goal: 140 },
      carbohydrates: { consumed: 160, goal: 290 },
      fat: { consumed: 48, goal: null },
    });

    expect(text).toContain('**Énergie** : 1480 / 2350 kcal (reste 870 kcal)');
    expect(text).toContain('**Protéines** : 150 / 140 g (10 g au-dessus)');
    expect(text).toContain("**Lipides** : 48 g (pas d'objectif fixé)");
  });

  it('signs the freshness, compares it with a week ago and says a curve still calibrating', () => {
    const text = formatTrainingLoadMarkdown({
      kind: 'trainingLoad',
      trainingDayId: '2026-12-20',
      fitness: 62,
      fatigue: 71,
      form: -9,
      formSeries: [4, 2, -1, -5, -8, -3, 1, 5, -9],
      calibrating: true,
    });

    expect(text).toContain('**Fraîcheur (TSB)** : -9 (il y a 7 jours : +2)');
    expect(text).toContain('de -9 à +5');
    expect(text).toContain('calibration');
  });

  it('lists each day, names an untitled session by its sport and marks one done', () => {
    const free = { sessions: [] };
    const text = formatWeekAheadMarkdown({
      kind: 'weekAhead',
      days: [
        {
          trainingDayId: '2026-12-20',
          sessions: [
            { title: null, type: 'RUN', durationMin: 45, intensity: 'ENDURANCE', completed: true },
          ],
        },
        ...['21', '22', '23', '24', '25', '26'].map((day) => ({
          trainingDayId: `2026-12-${day}`,
          ...free,
        })),
      ],
    });

    expect(text).toContain('- 2026-12-20 : RUN [RUN ENDURANCE 45 min] (faite)');
    expect(text).toContain('- 2026-12-21 : rien de prévu');
  });
});
