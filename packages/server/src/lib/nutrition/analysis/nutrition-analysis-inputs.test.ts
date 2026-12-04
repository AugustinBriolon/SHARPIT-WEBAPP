import { beforeEach, describe, expect, it, vi } from 'vitest';
import { getAthleteProfile } from '@sharpit/server/lib/queries';
import { loadNutritionAnalysisInput } from './nutrition-analysis-inputs';

vi.mock('@sharpit/db/client', () => ({
  prisma: {
    dailyNutrition: {
      findMany: vi.fn(async () => [
        {
          complete: true,
          meals: [],
          calories: 2000,
          protein: 120,
          carbohydrates: 250,
          fat: 60,
          fiber: 30,
          sugar: 40,
          goalCalories: 2400,
          exerciseCalories: 300,
        },
      ]),
    },
    activity: { findMany: vi.fn(async () => []) },
    plannedSession: { findMany: vi.fn(async () => []) },
  },
}));
vi.mock('@sharpit/app/lib/nutrition/food-log/nutrition-source', () => ({
  pickNutritionRow: (rows: unknown[]) => rows[0] ?? null,
}));
vi.mock('@sharpit/server/lib/nutrition/meal-display', () => ({
  normalizeStoredMeals: () => [{ entries: [{ name: 'Riz' }] }],
  formatMealLabel: (meal: string) => meal,
}));
vi.mock('@sharpit/server/lib/queries', () => ({ getAthleteProfile: vi.fn() }));
vi.mock('@sharpit/server/lib/nutrition/body-weight-for-fuel', () => ({
  getLatestBodyWeightKg: vi.fn(async () => 72),
}));
vi.mock('@sharpit/server/lib/nutrition/food-log/food-log-service', () => ({
  skippedMealsOf: vi.fn(async () => []),
}));
vi.mock('@sharpit/server/lib/nutrition/maintenance-estimate', () => ({
  loadMeasuredMaintenanceKcal: vi.fn(async () => null),
}));
vi.mock('@sharpit/server/lib/athlete-time-zone', () => ({
  athleteTimeZone: vi.fn(async () => 'Europe/Paris'),
  localDayAndMinute: () => ({ minute: 0 }),
}));

describe('the plate reading and a hidden Santé', () => {
  beforeEach(() => vi.mocked(getAthleteProfile).mockReset());

  it('reads the weight and its goal while Santé shows', async () => {
    vi.mocked(getAthleteProfile).mockResolvedValue({
      targetWeightKg: 70,
      featurePrefs: null,
    } as never);
    const input = await loadNutritionAnalysisInput('a1', '2026-12-03');
    expect(input?.weightKg).toBe(72);
    expect(input?.targetWeightKg).toBe(70);
  });

  it('leaves both out once the athlete hid Santé', async () => {
    vi.mocked(getAthleteProfile).mockResolvedValue({
      targetWeightKg: 70,
      featurePrefs: { version: 1, health: false },
    } as never);
    const input = await loadNutritionAnalysisInput('a1', '2026-12-03');
    expect(input?.weightKg).toBeNull();
    expect(input?.targetWeightKg).toBeNull();
  });
});
