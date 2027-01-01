import { describe, expect, it } from 'vitest';
import {
  buildNutritionAnalysisFacts,
  trainingLoadBand,
  type NutritionAnalysisInput,
} from './nutrition-analysis-facts';

function meal(label: string, protein: number, entries: string[] = ['Riz']) {
  return {
    label,
    calories: protein > 0 ? 500 : 0,
    protein,
    carbs: 60,
    fat: 15,
    entries: entries.map((name) => ({ name, calories: 100, protein: 5, carbs: 10, fat: 2 })),
  };
}

function input(overrides: Partial<NutritionAnalysisInput> = {}): NutritionAnalysisInput {
  return {
    day: '2026-09-10',
    complete: true,
    totals: { calories: 2400, protein: 120, carbohydrates: 300, fat: 80, fiber: 18, sugar: 140 },
    meals: [meal('Petit-déjeuner', 15), meal('Déjeuner', 40), meal('Dîner', 45)],
    energyBudgetKcal: 2600,
    weightKg: 70,
    targetWeightKg: null,
    diet: { ids: [], labels: [] },
    sessions: [{ type: 'RUN', minutes: 75, tss: 80 }],
    nextDayPlanned: [],
    ...overrides,
  };
}

describe('trainingLoadBand', () => {
  it('follows the IOC volume bands', () => {
    expect(trainingLoadBand(0)).toBe('rest');
    expect(trainingLoadBand(40)).toBe('light');
    expect(trainingLoadBand(75)).toBe('moderate');
    expect(trainingLoadBand(180)).toBe('high');
    expect(trainingLoadBand(300)).toBe('very_high');
  });
});

describe('buildNutritionAnalysisFacts', () => {
  it('compares carbohydrate and protein per kg to the load band', () => {
    const facts = buildNutritionAnalysisFacts(input());

    expect(facts.load).toMatchObject({ band: 'moderate', trainingMinutes: 75, tss: 80 });
    expect(facts.fuel).toMatchObject({
      carbsGPerKg: 4.29,
      carbTargetGPerKg: { min: 5, max: 7 },
      carbStatus: 'below',
      proteinGPerKg: 1.71,
      proteinStatus: 'within',
    });
  });

  it('counts meals that reach the 0.25 g/kg protein dose', () => {
    // 70 kg → 17.5 g per meal; breakfast (15 g) misses it.
    const facts = buildNutritionAnalysisFacts(input());
    expect(facts.fuel).toMatchObject({ mealsReachingProteinDose: 2, mealsWithFood: 3 });
  });

  it('replaces the endurance carbohydrate band by the ceiling of a declared low-carb diet', () => {
    const facts = buildNutritionAnalysisFacts(
      input({ diet: { ids: ['keto'], labels: ['Cétogène'] } }),
    );
    expect(facts.fuel).toMatchObject({
      carbTargetGPerKg: null,
      carbStatus: null,
      dietCarbCeilingG: 50,
    });
    expect(buildNutritionAnalysisFacts(input()).fuel.dietCarbCeilingG).toBeNull();
  });

  it('rounds the body weight the athlete reads', () => {
    const facts = buildNutritionAnalysisFacts(
      input({ weightKg: 81.082000000001, targetWeightKg: 78 }),
    );
    expect(facts.weightKg).toBe(81.1);
    expect(facts.weightGoal?.currentKg).toBe(81.1);
  });

  it('drops every per-kg fact without a body weight', () => {
    const facts = buildNutritionAnalysisFacts(input({ weightKg: null }));
    expect(facts.fuel).toMatchObject({
      carbsGPerKg: null,
      carbStatus: null,
      proteinGPerKg: null,
      mealsReachingProteinDose: null,
    });
  });

  it('flags low fibre and a high sugar share', () => {
    const facts = buildNutritionAnalysisFacts(input());
    expect(facts.quality).toEqual({
      fiberG: 18,
      fiberBelowFloor: true,
      sugarG: 140,
      sugarEnergyShare: 0.23,
      sugarWatch: true,
    });
  });

  it('reads the weight goal against the energy budget', () => {
    const facts = buildNutritionAnalysisFacts(input({ targetWeightKg: 67 }));
    expect(facts.weightGoal).toEqual({
      targetKg: 67,
      currentKg: 70,
      direction: 'lose',
      energyBudgetKcal: 2600,
      energyBalanceKcal: -200,
      measuredMaintenanceKcal: null,
    });
    expect(buildNutritionAnalysisFacts(input()).weightGoal).toBeNull();
    expect(buildNutritionAnalysisFacts(input({ targetWeightKg: 70.3 })).weightGoal?.direction).toBe(
      'maintain',
    );
  });

  it('carries diet conflicts found in the entries', () => {
    const facts = buildNutritionAnalysisFacts(
      input({
        diet: { ids: ['vegetarian'], labels: ['Végétarien'] },
        meals: [meal('Déjeuner', 40, ['Steak haché', 'Haricots verts'])],
      }),
    );
    expect(facts.diet.conflicts).toEqual([
      {
        dietId: 'vegetarian',
        kind: 'product',
        meal: 'Déjeuner',
        entry: 'Steak haché',
        detail: 'steak',
      },
    ]);
  });

  it('reports what was logged', () => {
    const facts = buildNutritionAnalysisFacts(
      input({
        complete: false,
        meals: [meal('Déjeuner', 30, ['Riz', 'Poulet']), meal('Dîner', 0, [])],
      }),
    );
    expect(facts.logging).toEqual({
      entryCount: 2,
      mealCount: 1,
      complete: false,
      partial: true,
      skippedMeals: [],
    });
  });

  it('carries the meals skipped on purpose to the reading', () => {
    const facts = buildNutritionAnalysisFacts(
      input({ complete: true, skippedMeals: ['Déjeuner'], meals: [meal('Dîner', 50, ['Riz'])] }),
    );
    expect(facts.logging.skippedMeals).toEqual(['Déjeuner']);
  });
});

describe('load band — intensity counts, not minutes alone', () => {
  it('a short hard session is at least a moderate day', () => {
    const facts = buildNutritionAnalysisFacts(
      input({ sessions: [{ type: 'RUN', minutes: 40, tss: 95 }] }),
    );
    expect(facts.load.band).toBe('moderate');
  });

  it('a very hard hour is a high day', () => {
    const facts = buildNutritionAnalysisFacts(
      input({ sessions: [{ type: 'BIKE', minutes: 80, tss: 160 }] }),
    );
    expect(facts.load.band).toBe('high');
  });

  it('never lowers the band the minutes give', () => {
    const facts = buildNutritionAnalysisFacts(
      input({ sessions: [{ type: 'BIKE', minutes: 300, tss: 90 }] }),
    );
    expect(facts.load.band).toBe('very_high');
  });
});

describe('timing (ADR-137)', () => {
  it('leaves the facts as they were when no food carries a time', () => {
    const facts = buildNutritionAnalysisFacts(
      input({ sessions: [{ type: 'RUN', minutes: 75, tss: 80, start: '18:00' }] }),
    );
    expect(facts).not.toHaveProperty('timing');
    expect(facts.load.sessions).toEqual([{ type: 'RUN', minutes: 75, tss: 80 }]);
  });

  it('reads when the day was eaten and when its sessions started', () => {
    const timed = (label: string, times: Array<string | undefined>) => ({
      ...meal(label, 30),
      entries: times.map((time, index) => ({
        name: `Aliment ${index}`,
        calories: 100,
        protein: 10,
        carbs: 10,
        fat: 2,
        ...(time ? { time } : {}),
      })),
    });
    const facts = buildNutritionAnalysisFacts(
      input({
        meals: [
          timed('Petit-déjeuner', ['07:40', undefined]),
          timed('Collations', ['16:30', '10:05']),
        ],
        sessions: [
          { type: 'RUN', minutes: 75, tss: 80, start: '18:00' },
          { type: 'STRENGTH', minutes: 30, tss: null, start: null },
        ],
      }),
    );
    expect(facts.timing).toEqual({
      timedEntries: 3,
      firstEaten: '07:40',
      lastEaten: '16:30',
      meals: [
        { meal: 'Petit-déjeuner', from: '07:40', to: '07:40' },
        { meal: 'Collations', from: '10:05', to: '16:30' },
      ],
      sessions: [{ type: 'RUN', start: '18:00', minutes: 75 }],
    });
  });
});

describe('a day written in part is a minimum (ADR-264)', () => {
  /** The owner's 20 December: three meals, one of them a glass of juice. */
  const december = (overrides: Partial<NutritionAnalysisInput> = {}) =>
    buildNutritionAnalysisFacts(
      input({
        totals: {
          calories: 1581,
          protein: 72,
          carbohydrates: 152,
          fat: 71,
          fiber: 10.5,
          sugar: 40,
        },
        energyBudgetKcal: 2400,
        weightKg: 82.2,
        targetWeightKg: 78,
        goals: { proteinG: 90, carbsG: 300 },
        sessions: [],
        ...overrides,
      }),
    );

  it('is seen in the energy, not in the count of meals', () => {
    expect(december().logging).toMatchObject({ complete: true, partial: true });
    expect(december({ totals: { ...input().totals, calories: 2100 } }).logging.partial).toBe(false);
  });

  it('gives the model no gap to speak of', () => {
    const facts = december();
    expect(facts.fuel).toMatchObject({
      carbStatus: null,
      carbTargetGPerKg: null,
      proteinStatus: null,
      proteinTargetGPerKg: null,
      mealsReachingProteinDose: null,
    });
    expect(facts.quality.fiberBelowFloor).toBeNull();
    expect(facts.weightGoal).toMatchObject({ energyBudgetKcal: null, energyBalanceKcal: null });
  });

  it('still says what was reached', () => {
    const facts = december({ goals: { proteinG: 70, carbsG: 300 } });
    expect(facts.fuel).toMatchObject({ proteinStatus: 'within', proteinTargetFrom: 'athlete' });
  });

  it('believes a light day whose meals were skipped on purpose', () => {
    expect(december({ skippedMeals: ['Petit-déjeuner'] }).logging.partial).toBe(false);
  });
});

describe('whose target', () => {
  it('holds the athlete to their own goal, and to the published band without one', () => {
    // 90 g over 70 kg: 1.29 g/kg, under the band and yet what they chose.
    const own = buildNutritionAnalysisFacts(input({ goals: { proteinG: 90, carbsG: null } })).fuel;
    expect(own).toMatchObject({
      proteinTargetGPerKg: { min: 1.29, max: 2 },
      proteinTargetFrom: 'athlete',
      proteinStatus: 'within',
      carbTargetFrom: 'reference',
    });
    expect(buildNutritionAnalysisFacts(input()).fuel).toMatchObject({
      proteinTargetGPerKg: { min: 1.4, max: 2 },
      proteinTargetFrom: 'reference',
    });
  });
});
