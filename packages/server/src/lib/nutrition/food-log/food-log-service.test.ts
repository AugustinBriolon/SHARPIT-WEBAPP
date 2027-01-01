import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('@sharpit/db/client', () => ({
  prisma: {
    $transaction: vi.fn((writes: Promise<unknown>[]) => Promise.all(writes)),
    foodLogEntry: {
      groupBy: vi.fn(),
      findMany: vi.fn(),
      findFirst: vi.fn(),
      create: vi.fn(),
      update: vi.fn(),
      delete: vi.fn(),
    },
    foodProduct: {
      findFirst: vi.fn(),
      findUnique: vi.fn(),
      findUniqueOrThrow: vi.fn(),
      findMany: vi.fn(),
      upsert: vi.fn(),
      update: vi.fn(),
      delete: vi.fn(),
    },
    dailyNutrition: { upsert: vi.fn(), deleteMany: vi.fn() },
    foodLogSkippedMeal: { findMany: vi.fn(), upsert: vi.fn(), deleteMany: vi.fn() },
    foodLogGroup: {
      create: vi.fn(),
      findUnique: vi.fn(),
      findFirst: vi.fn(),
      delete: vi.fn(),
      deleteMany: vi.fn(),
    },
    athleteProfile: { findUnique: vi.fn(), update: vi.fn() },
  },
}));
vi.mock('@sharpit/server/lib/engines/observation-engine', () => ({
  observationEngine: { ingest: vi.fn() },
}));
vi.mock('./open-food-facts-client', () => ({ fetchOffProduct: vi.fn() }));

const SKYR = {
  id: 'p-skyr',
  source: 'OFF',
  barcode: '5690845000621',
  name: 'Skyr',
  brand: 'Isey',
  kcalPer100g: 62,
  proteinPer100g: 11,
  carbsPer100g: 4,
  fatPer100g: 0.2,
  fiberPer100g: null,
  sugarPer100g: 4,
  saltPer100g: 0.1,
  saturatedFatPer100g: 0.1,
  health: {
    score: 80,
    scoreVersion: 2,
    coverage: 'full',
    detail: 'full',
    dietFacts: { vegan: 'no', vegetarian: 'yes', gluten: 'absent', milk: 'contains' },
  },
  verification: null,
  fetchedAt: new Date(),
};

const MAPPED_SKYR = {
  barcode: SKYR.barcode,
  name: SKYR.name,
  brand: SKYR.brand,
  kcalPer100g: SKYR.kcalPer100g,
  proteinPer100g: SKYR.proteinPer100g,
  carbsPer100g: SKYR.carbsPer100g,
  fatPer100g: SKYR.fatPer100g,
  fiberPer100g: null,
  sugarPer100g: SKYR.sugarPer100g,
  saltPer100g: SKYR.saltPer100g,
  saturatedFatPer100g: SKYR.saturatedFatPer100g,
  servingGrams: null,
  servingLabel: null,
  health: SKYR.health,
  verification: null,
  quality: { labelComplete: true, soldInFrance: true, scans: null },
};

const DAY = new Date('2026-10-01T00:00:00.000Z');

function storedEntry(patch: object = {}) {
  return {
    id: 'e1',
    athleteId: 'athlete-1',
    date: DAY,
    meal: 'BREAKFAST',
    productId: 'p-skyr',
    name: 'Skyr',
    brand: 'Isey',
    grams: 150,
    kcal: 93,
    protein: 16.5,
    carbs: 6,
    fat: 0.3,
    fiber: null,
    sugar: 6,
    createdAt: DAY,
    ...patch,
  };
}

async function setup() {
  const { prisma } = await import('@sharpit/db/client');
  const service = await import('./food-log-service');
  const { observationEngine } = await import('@sharpit/server/lib/engines/observation-engine');
  vi.mocked(prisma.athleteProfile.findUnique).mockResolvedValue({
    nutritionTargetKcal: 2600,
    nutritionTargetProteinG: 140,
    nutritionTargetCarbsG: null,
    nutritionTargetFatG: null,
  } as never);
  vi.mocked(prisma.foodLogSkippedMeal.findMany).mockResolvedValue([]);
  return { prisma, service, observationEngine };
}

describe('food log service', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.spyOn(console, 'error').mockImplementation(() => {});
  });

  it('offers the foods eaten three times or more, the most often first (ADR-263)', async () => {
    const { prisma, service } = await setup();
    vi.mocked(prisma.foodLogEntry.groupBy).mockResolvedValue([
      { productId: 'p-eggs', _count: { _all: 10 } },
      { productId: 'p-skyr', _count: { _all: 3 } },
      { productId: 'p-once', _count: { _all: 2 } },
    ] as never);
    vi.mocked(prisma.foodProduct.findMany).mockResolvedValue([
      SKYR,
      { ...SKYR, id: 'p-eggs', name: 'Œufs' },
    ] as never);
    vi.mocked(prisma.foodLogEntry.findMany).mockResolvedValue([
      { productId: 'p-eggs', grams: 200 },
    ] as never);

    const usual = await service.usualFoods('athlete-1');

    expect(usual.map(({ product, lastGrams }) => [product.id, lastGrams])).toEqual([
      ['p-eggs', 200],
      ['p-skyr', 100],
    ]);
    expect(prisma.foodProduct.findMany).toHaveBeenCalledWith({
      where: { id: { in: ['p-eggs', 'p-skyr'] } },
    });
  });

  it('marks a day complete once the main meals are eaten or skipped (ADR-113)', async () => {
    const { prisma, service, observationEngine } = await setup();
    vi.mocked(prisma.foodLogEntry.findMany).mockResolvedValue([
      storedEntry(),
      storedEntry({ id: 'e2', meal: 'DINNER' }),
    ] as never);
    vi.mocked(prisma.foodLogSkippedMeal.findMany).mockResolvedValue([{ meal: 'LUNCH' }] as never);

    const skipped = await service.setMealSkipped('athlete-1', '2026-10-01', 'LUNCH', true);

    expect(prisma.foodLogSkippedMeal.upsert).toHaveBeenCalledWith(
      expect.objectContaining({ create: { athleteId: 'athlete-1', date: DAY, meal: 'LUNCH' } }),
    );
    expect(prisma.foodLogSkippedMeal.deleteMany).toHaveBeenCalledWith({
      where: { athleteId: 'athlete-1', date: DAY, meal: { in: ['BREAKFAST', 'DINNER'] } },
    });
    expect(prisma.dailyNutrition.upsert).toHaveBeenCalledWith(
      expect.objectContaining({ update: expect.objectContaining({ complete: true }) }),
    );
    expect(observationEngine.ingest).toHaveBeenCalledWith(
      'athlete-1',
      expect.objectContaining({ diaryComplete: true }),
    );
    expect(skipped).toEqual(['LUNCH']);
  });

  it('keeps a day incomplete while a main meal is neither eaten nor skipped', async () => {
    const { prisma, service } = await setup();
    vi.mocked(prisma.foodLogEntry.findMany).mockResolvedValue([storedEntry()] as never);

    await service.recomputeFoodLogDay('athlete-1', '2026-10-01');

    expect(prisma.dailyNutrition.upsert).toHaveBeenCalledWith(
      expect.objectContaining({ update: expect.objectContaining({ complete: false }) }),
    );
  });

  it('logs a portion of a product, snapshotting its nutrients, then rebuilds the day', async () => {
    const { prisma, service, observationEngine } = await setup();
    vi.mocked(prisma.foodProduct.findFirst).mockResolvedValue(SKYR as never);
    vi.mocked(prisma.foodLogEntry.create).mockResolvedValue(storedEntry() as never);
    vi.mocked(prisma.foodLogEntry.findMany).mockResolvedValue([storedEntry()] as never);

    await service.addFoodLogEntry('athlete-1', {
      trainingDayId: '2026-10-01',
      meal: 'BREAKFAST',
      grams: 150,
      productId: 'p-skyr',
    });

    expect(prisma.foodLogEntry.create).toHaveBeenCalledWith({
      data: expect.objectContaining({ kcal: 93, protein: 16.5, name: 'Skyr', productId: 'p-skyr' }),
    });
    expect(prisma.dailyNutrition.upsert).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          athleteId_date_provider: { athleteId: 'athlete-1', date: DAY, provider: 'sharpit' },
        },
        create: expect.objectContaining({ calories: 93, goalCalories: 2600, goalProtein: 140 }),
      }),
    );
    expect(observationEngine.ingest).toHaveBeenCalledWith(
      'athlete-1',
      expect.objectContaining({
        type: 'NUTRITION',
        source: 'MANUAL',
        energyKcal: 93,
        entryCount: 1,
      }),
    );
  });

  it('answers an entry sent twice under the same id without storing it again', async () => {
    const { prisma, service } = await setup();
    const id = '6f1d7a52-0c1e-4a7e-9a52-2f6a1a1f0a11';
    vi.mocked(prisma.foodLogEntry.findMany).mockResolvedValue([storedEntry({ id })] as never);
    const input = {
      id,
      trainingDayId: '2026-10-01',
      meal: 'LUNCH' as const,
      grams: 150,
      productId: 'p-skyr',
    };

    expect(await service.addFoodLogEntry('athlete-1', input)).toMatchObject({ id });
    expect(await service.addFoodLogEntries('athlete-1', [input])).toMatchObject([{ id }]);
    expect(prisma.foodLogEntry.findMany).toHaveBeenCalledWith({
      where: { athleteId: 'athlete-1', id: { in: [id] } },
    });
    expect(prisma.foodLogEntry.create).not.toHaveBeenCalled();
  });

  it('logs several entries in one transaction, in order, and rebuilds the day once', async () => {
    const { prisma, service } = await setup();
    vi.mocked(prisma.foodProduct.findFirst).mockResolvedValue(SKYR as never);
    vi.mocked(prisma.foodProduct.findUnique).mockResolvedValue(SKYR as never);
    vi.mocked(prisma.foodLogEntry.create)
      .mockResolvedValueOnce(storedEntry({ id: 'e1' }) as never)
      .mockResolvedValueOnce(storedEntry({ id: 'e2', productId: null, name: 'Frites' }) as never);
    vi.mocked(prisma.foodLogEntry.findMany).mockResolvedValue([storedEntry()] as never);

    const entries = await service.addFoodLogEntries('athlete-1', [
      { trainingDayId: '2026-10-01', meal: 'LUNCH', grams: 150, productId: 'p-skyr' },
      {
        trainingDayId: '2026-10-01',
        meal: 'LUNCH',
        grams: 200,
        quick: { name: 'Frites', kcal: 600, protein: 6, carbs: 70, fat: 30 },
      },
    ]);

    expect(entries.map((entry) => entry.id)).toEqual(['e1', 'e2']);
    expect(prisma.$transaction).toHaveBeenCalledTimes(1);
    expect(prisma.foodLogEntry.create).toHaveBeenCalledTimes(2);
    expect(prisma.dailyNutrition.upsert).toHaveBeenCalledTimes(1);
  });

  it('logs a batch as one named meal: the group and its foods in one transaction', async () => {
    const { prisma, service } = await setup();
    vi.mocked(prisma.foodLogGroup.create).mockResolvedValue({ id: 'g1' } as never);
    vi.mocked(prisma.foodLogEntry.create).mockImplementation((async ({
      data,
    }: {
      data: { name: string; groupId: string | null };
    }) => storedEntry({ id: data.name, productId: null, ...data })) as never);
    vi.mocked(prisma.foodLogEntry.findMany).mockResolvedValue([storedEntry()] as never);
    const quick = (name: string) => ({
      trainingDayId: '2026-10-01',
      meal: 'LUNCH' as const,
      grams: 100,
      quick: { name, kcal: 300, protein: 10, carbs: 30, fat: 12 },
    });

    const entries = await service.addFoodLogEntries(
      'athlete-1',
      [quick('Pain pita'), quick('Frites')],
      undefined,
      { label: 'Kebab complet' },
    );

    expect(prisma.$transaction).toHaveBeenCalledTimes(1);
    const group = vi.mocked(prisma.foodLogGroup.create).mock.calls[0][0].data;
    expect(group).toMatchObject({ athleteId: 'athlete-1', label: 'Kebab complet' });
    // In order, each food under the group's id, and named on the way back without a read.
    expect(entries.map((entry) => [entry.name, entry.groupId, entry.groupLabel])).toEqual([
      ['Pain pita', group.id, 'Kebab complet'],
      ['Frites', group.id, 'Kebab complet'],
    ]);
    expect(prisma.foodLogGroup.findUnique).not.toHaveBeenCalled();
  });

  it('leaves a batch without a group ungrouped', async () => {
    const { prisma, service } = await setup();
    vi.mocked(prisma.foodLogEntry.create).mockResolvedValue(
      storedEntry({ productId: null, groupId: null }) as never,
    );
    vi.mocked(prisma.foodLogEntry.findMany).mockResolvedValue([storedEntry()] as never);

    const [entry] = await service.addFoodLogEntries('athlete-1', [
      {
        trainingDayId: '2026-10-01',
        meal: 'LUNCH',
        grams: 100,
        quick: { name: 'Riz', kcal: 130, protein: 3, carbs: 28, fat: 0 },
      },
    ]);

    expect(prisma.foodLogGroup.create).not.toHaveBeenCalled();
    expect(entry.groupLabel).toBeNull();
  });

  it('drops a named meal once its last food is deleted, and deletes one whole', async () => {
    const { prisma, service } = await setup();
    vi.mocked(prisma.foodLogEntry.findFirst).mockResolvedValue(
      storedEntry({ groupId: 'g1' }) as never,
    );
    vi.mocked(prisma.foodLogEntry.findMany).mockResolvedValue([]);

    await service.deleteFoodLogEntry('athlete-1', 'e1');
    expect(prisma.foodLogGroup.deleteMany).toHaveBeenCalledWith({
      where: { id: 'g1', entries: { none: {} } },
    });

    vi.mocked(prisma.foodLogGroup.findFirst).mockResolvedValue({
      id: 'g1',
      entries: [{ date: DAY }, { date: DAY }],
    } as never);
    await service.deleteFoodLogGroup('athlete-1', 'g1');
    expect(prisma.foodLogGroup.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({ where: { id: 'g1', athleteId: 'athlete-1' } }),
    );
    expect(prisma.foodLogGroup.delete).toHaveBeenCalledWith({ where: { id: 'g1' } });

    // Another athlete's meal is not found, and nothing is deleted.
    vi.mocked(prisma.foodLogGroup.findFirst).mockResolvedValue(null);
    vi.mocked(prisma.foodLogGroup.delete).mockClear();
    await expect(service.deleteFoodLogGroup('athlete-2', 'g1')).rejects.toBeInstanceOf(
      service.FoodLogNotFoundError,
    );
    expect(prisma.foodLogGroup.delete).not.toHaveBeenCalled();
  });

  it('writes nothing of a batch when one food is not the athlete’s', async () => {
    const { prisma, service } = await setup();
    vi.mocked(prisma.foodProduct.findFirst).mockResolvedValue(null);

    await expect(
      service.addFoodLogEntries('athlete-1', [
        {
          trainingDayId: '2026-10-01',
          meal: 'LUNCH',
          grams: 100,
          quick: { name: 'Riz', kcal: 130, protein: 0, carbs: 0, fat: 0 },
        },
        { trainingDayId: '2026-10-01', meal: 'LUNCH', grams: 100, productId: 'someone-elses' },
      ]),
    ).rejects.toBeInstanceOf(service.FoodLogNotFoundError);
    expect(prisma.$transaction).not.toHaveBeenCalled();
    expect(prisma.foodLogEntry.create).not.toHaveBeenCalled();
  });

  it("never logs another athlete's own food", async () => {
    const { prisma, service } = await setup();
    vi.mocked(prisma.foodProduct.findFirst).mockResolvedValue(null);

    await expect(
      service.addFoodLogEntry('athlete-1', {
        trainingDayId: '2026-10-01',
        meal: 'LUNCH',
        grams: 100,
        productId: 'someone-elses',
      }),
    ).rejects.toBeInstanceOf(service.FoodLogNotFoundError);
    expect(prisma.foodProduct.findFirst).toHaveBeenCalledWith({
      where: {
        id: 'someone-elses',
        OR: [{ source: { in: ['OFF', 'CIQUAL', 'MENU'] } }, { ownerId: 'athlete-1' }],
      },
    });
    expect(prisma.foodLogEntry.create).not.toHaveBeenCalled();
  });

  it('drops the day row when its last entry is deleted', async () => {
    const { prisma, service, observationEngine } = await setup();
    vi.mocked(prisma.foodLogEntry.findFirst).mockResolvedValue(storedEntry() as never);
    vi.mocked(prisma.foodLogEntry.findMany).mockResolvedValue([]);

    await service.deleteFoodLogEntry('athlete-1', 'e1');

    expect(prisma.dailyNutrition.deleteMany).toHaveBeenCalledWith({
      where: { athleteId: 'athlete-1', date: DAY, provider: 'sharpit' },
    });
    expect(prisma.dailyNutrition.upsert).not.toHaveBeenCalled();
    expect(observationEngine.ingest).not.toHaveBeenCalled();
  });

  it('rescales a quick add by its own kcal per gram', async () => {
    const { prisma, service } = await setup();
    const quick = storedEntry({ productId: null, grams: 200, kcal: 400, protein: 20 });
    vi.mocked(prisma.foodLogEntry.findFirst).mockResolvedValue(quick as never);
    vi.mocked(prisma.foodLogEntry.update).mockResolvedValue(quick as never);
    vi.mocked(prisma.foodLogEntry.findMany).mockResolvedValue([quick] as never);

    await service.updateFoodLogEntry('athlete-1', 'e1', { grams: 100 });

    expect(prisma.foodLogEntry.update).toHaveBeenCalledWith({
      where: { id: 'e1' },
      data: expect.objectContaining({ grams: 100, kcal: 200, protein: 10 }),
    });
  });

  it('answers a new portion with the food score, so the row keeps it', async () => {
    const { prisma, service } = await setup();
    const logged = storedEntry({ productId: 'p-skyr', grams: 150 });
    vi.mocked(prisma.foodLogEntry.findFirst).mockResolvedValue(logged as never);
    vi.mocked(prisma.foodProduct.findUnique).mockResolvedValue(SKYR as never);
    vi.mocked(prisma.foodLogEntry.update).mockResolvedValue({ ...logged, grams: 200 } as never);
    vi.mocked(prisma.foodLogEntry.findMany).mockResolvedValue([logged] as never);

    const entry = await service.updateFoodLogEntry('athlete-1', 'e1', { grams: 200 });

    expect(entry).toMatchObject({ grams: 200, health: { score: 80 } });
  });

  it('scores a quick add from its own macros, read per 100 g', async () => {
    const { prisma, service } = await setup();
    const quick = storedEntry({
      productId: null,
      grams: 200,
      kcal: 900,
      protein: 4,
      carbs: 20,
      fat: 80,
      sugar: null,
    });
    vi.mocked(prisma.foodLogEntry.findMany).mockResolvedValue([
      { ...quick, product: null },
    ] as never);

    const [entry] = await service.listFoodLogDay('athlete-1', '2026-10-10', {
      ids: ['keto'],
      labels: ['Cétogène'],
    });
    const fromLabel = service.servedProduct(
      {
        source: 'CUSTOM',
        kcalPer100g: 450,
        proteinPer100g: 2,
        carbsPer100g: 10,
        fatPer100g: 40,
        fiberPer100g: null,
        sugarPer100g: null,
        saltPer100g: null,
        saturatedFatPer100g: null,
      } as never,
      { ids: ['keto'], labels: ['Cétogène'] },
    );

    expect(entry?.health?.score).toEqual(expect.any(Number));
    expect(entry?.health).toEqual(fromLabel.health);
  });

  it('leaves a quick add with no weight unscored', async () => {
    const { service } = await setup();
    const health = service.quickHealth(
      { grams: 0, kcal: 100, protein: 1, carbs: 1, fat: 1, fiber: null, sugar: null },
      { ids: [], labels: [] },
    );
    expect(health).toBeNull();
  });

  it('serves a fresh cached barcode without calling Open Food Facts', async () => {
    const { prisma, service } = await setup();
    const { fetchOffProduct } = await import('./open-food-facts-client');
    vi.mocked(prisma.foodProduct.findUnique).mockResolvedValue(SKYR as never);

    expect(await service.findProductByBarcode('5690845000621')).toBe(SKYR);
    expect(fetchOffProduct).not.toHaveBeenCalled();
  });

  it('keeps a stale cached product when Open Food Facts is down', async () => {
    const { prisma, service } = await setup();
    const { fetchOffProduct } = await import('./open-food-facts-client');
    const stale = { ...SKYR, fetchedAt: new Date('2025-01-01') };
    vi.mocked(prisma.foodProduct.findUnique).mockResolvedValue(stale as never);
    vi.mocked(fetchOffProduct).mockRejectedValue(new Error('503'));

    expect(await service.findProductByBarcode('5690845000621')).toBe(stale);
  });

  it('stores a percent split in grams too, so every reader keeps reading grams', async () => {
    const { prisma, service } = await setup();
    vi.mocked(prisma.foodLogEntry.findMany).mockResolvedValue([]);

    await service.setNutritionTargets(
      'athlete-1',
      { mode: 'PERCENT', kcal: 2600, proteinPct: 25, carbsPct: 50, fatPct: 25 },
      '2026-10-01',
    );

    expect(prisma.athleteProfile.update).toHaveBeenCalledWith({
      where: { id: 'athlete-1' },
      data: {
        nutritionTargetMode: 'PERCENT',
        nutritionTargetKcal: 2600,
        nutritionTargetProteinPct: 25,
        nutritionTargetCarbsPct: 50,
        nutritionTargetFatPct: 25,
        nutritionTargetProteinG: 163,
        nutritionTargetCarbsG: 325,
        nutritionTargetFatG: 72,
      },
    });
  });

  it('forgets the split when the athlete goes back to grams', async () => {
    const { prisma, service } = await setup();
    vi.mocked(prisma.foodLogEntry.findMany).mockResolvedValue([]);

    await service.setNutritionTargets('athlete-1', { proteinG: 150 }, '2026-10-01');

    expect(prisma.athleteProfile.update).toHaveBeenCalledWith({
      where: { id: 'athlete-1' },
      data: {
        nutritionTargetMode: 'GRAMS',
        nutritionTargetProteinPct: null,
        nutritionTargetCarbsPct: null,
        nutritionTargetFatPct: null,
        nutritionTargetProteinG: 150,
      },
    });
  });

  it("edits and deletes only the athlete's own food", async () => {
    const { prisma, service } = await setup();
    vi.mocked(prisma.foodProduct.findFirst).mockResolvedValueOnce({ id: 'mine' } as never);
    vi.mocked(prisma.foodProduct.findUniqueOrThrow).mockResolvedValueOnce({
      id: 'mine',
      sugarPer100g: 4,
      saltPer100g: null,
      saturatedFatPer100g: null,
    } as never);

    await service.updateCustomFood('athlete-1', 'mine', { kcalPer100g: 120 });

    expect(prisma.foodProduct.findFirst).toHaveBeenCalledWith({
      where: { id: 'mine', ownerId: 'athlete-1', source: 'CUSTOM' },
      select: { id: true },
    });
    expect(prisma.foodProduct.update).toHaveBeenCalledWith({
      where: { id: 'mine' },
      data: expect.objectContaining({
        kcalPer100g: 120,
        health: expect.objectContaining({ coverage: 'partial', scoreVersion: 2 }),
      }),
    });

    vi.mocked(prisma.foodProduct.findFirst).mockResolvedValueOnce(null);
    await expect(service.deleteCustomFood('athlete-1', 'skyr')).rejects.toBeInstanceOf(
      service.FoodLogNotFoundError,
    );
    expect(prisma.foodProduct.delete).not.toHaveBeenCalled();
  });

  it('attaches a live Sharpit score to the day, refreshing products that still lack one', async () => {
    const { prisma, service } = await setup();
    const { fetchOffProduct } = await import('./open-food-facts-client');
    const unscored = {
      ...SKYR,
      health: null,
      fetchedAt: new Date('2020-01-01T00:00:00.000Z'),
    };
    const scored = { ...SKYR, health: { ...SKYR.health, score: 72 } };
    vi.mocked(prisma.foodLogEntry.findMany).mockResolvedValue([
      { ...storedEntry(), product: unscored },
    ] as never);
    vi.mocked(prisma.foodProduct.findUnique).mockResolvedValue(unscored as never);
    vi.mocked(fetchOffProduct).mockResolvedValue({
      ...MAPPED_SKYR,
      health: scored.health,
    } as never);
    vi.mocked(prisma.foodProduct.upsert).mockResolvedValue(scored as never);

    const day = await service.listFoodLogDay('athlete-1', '2026-10-01');

    expect(day).toEqual([
      expect.objectContaining({
        id: 'e1',
        health: expect.objectContaining({ score: 72, scoreVersion: 2, dietFit: [] }),
      }),
    ]);
  });

  it('re-reads OFF for a product cached from a search hit, to get its additives', async () => {
    const { prisma, service } = await setup();
    const { fetchOffProduct } = await import('./open-food-facts-client');
    const summary = { ...SKYR, health: { ...SKYR.health, detail: 'summary' } };
    vi.mocked(prisma.foodProduct.findUnique).mockResolvedValue(summary as never);
    vi.mocked(fetchOffProduct).mockResolvedValue(MAPPED_SKYR as never);
    vi.mocked(prisma.foodProduct.upsert).mockResolvedValue(SKYR as never);

    expect(await service.findProductByBarcode(SKYR.barcode)).toBe(SKYR);
    expect(fetchOffProduct).toHaveBeenCalledWith(SKYR.barcode);
  });

  it('keeps a current product as stored when a search hit comes back', async () => {
    const { prisma, service } = await setup();
    const outdated = { ...SKYR, id: 'p-old', barcode: '111', health: { scoreVersion: 1 } };
    vi.mocked(prisma.foodProduct.findMany).mockResolvedValue([SKYR, outdated] as never);
    vi.mocked(prisma.foodProduct.upsert).mockResolvedValue({ ...outdated, id: 'p-new' } as never);

    const cached = await service.cacheSearchResults([
      MAPPED_SKYR,
      { ...MAPPED_SKYR, barcode: '111' },
    ] as never);

    expect(cached.map((product) => product.id)).toEqual(['p-skyr', 'p-new']);
    expect(prisma.foodProduct.upsert).toHaveBeenCalledTimes(1);
    expect(prisma.foodProduct.upsert).toHaveBeenCalledWith(
      expect.objectContaining({ where: { barcode: '111' } }),
    );
  });

  it('caches a Ciqual food once, keeping a current row as stored', async () => {
    const { prisma, service } = await setup();
    const { ciqualFoodByCode } = await import('./ciqual-search');
    const banana = ciqualFoodByCode(13005)!;
    const egg = ciqualFoodByCode(22000) ?? { ...banana, ciqualCode: 22000 };
    const stored = { id: 'p-banana', ciqualCode: 13005, health: banana.health };
    vi.mocked(prisma.foodProduct.findMany).mockResolvedValue([stored] as never);
    vi.mocked(prisma.foodProduct.upsert).mockResolvedValue({ id: 'p-egg' } as never);

    const cached = await service.cacheGenericFoods([banana, egg]);

    expect(cached.map((product) => product.id)).toEqual(['p-banana', 'p-egg']);
    expect(prisma.foodProduct.upsert).toHaveBeenCalledTimes(1);
    expect(prisma.foodProduct.upsert).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { ciqualCode: 22000 },
        create: expect.objectContaining({ source: 'CIQUAL', ciqualCode: 22000 }),
      }),
    );
  });

  it("ranks the athlete's own foods by how their name reads against the query", async () => {
    const { prisma, service } = await setup();
    vi.mocked(prisma.foodProduct.findMany).mockResolvedValue([
      { id: 'a', name: 'Porridge banane' },
      { id: 'b', name: 'Banane' },
      { id: 'c', name: 'Pomme' },
    ] as never);

    const found = await service.searchOwnFoods('athlete-1', 'banane');

    expect(found.map((product) => product.id)).toEqual(['b', 'a']);
  });

  it('finds an own food by its brand and in any word order', async () => {
    const { prisma, service } = await setup();
    vi.mocked(prisma.foodProduct.findMany).mockResolvedValue([
      { id: 'mine', name: 'Skyr vanille', brand: 'Maison' },
    ] as never);

    expect(await service.searchOwnFoods('athlete-1', 'maison skyr')).toHaveLength(1);
    expect(await service.searchOwnFoods('athlete-1', 'skyr fraise')).toHaveLength(0);
  });

  it('lists the foods already eaten that match, the most eaten first', async () => {
    const { prisma, service } = await setup();
    vi.mocked(prisma.foodLogEntry.groupBy).mockResolvedValue([
      { productId: 'rare', _count: { _all: 2 } },
      { productId: 'often', _count: { _all: 9 } },
      { productId: 'apple', _count: { _all: 30 } },
    ] as never);
    vi.mocked(prisma.foodProduct.findMany).mockResolvedValue([
      { id: 'rare', name: 'Skyr', brand: 'Isey' },
      { id: 'often', name: 'Skyr', brand: 'Siggi' },
      { id: 'apple', name: 'Pomme', brand: null },
    ] as never);
    vi.mocked(prisma.foodLogEntry.findMany).mockResolvedValue([
      { productId: 'often', grams: 150 },
    ] as never);

    const eaten = await service.searchEatenFoods('athlete-1', 'skyr');

    expect(eaten.map((food) => [food.product.id, food.timesEaten, food.lastGrams])).toEqual([
      ['often', 9, 150],
      ['rare', 2, 100],
    ]);
  });

  it('opens « banane » on the Ciqual banana even when a same-named product was eaten more (ADR-122)', async () => {
    const { prisma, service } = await setup();
    vi.mocked(prisma.foodLogEntry.groupBy).mockResolvedValue([
      { productId: 'off-banane', _count: { _all: 2 } },
      { productId: 'ciqual-banane', _count: { _all: 1 } },
    ] as never);
    vi.mocked(prisma.foodProduct.findMany).mockResolvedValue([
      { id: 'off-banane', name: 'Banane', brand: 'Banane', kcalPer100g: 520, ciqualCode: null },
      {
        id: 'ciqual-banane',
        name: 'Banane, pulpe, crue',
        brand: null,
        kcalPer100g: 90.5,
        ciqualCode: 13005,
      },
    ] as never);
    vi.mocked(prisma.foodLogEntry.findMany).mockResolvedValue([]);

    const eaten = await service.searchEatenFoods('athlete-1', 'banane');

    expect(eaten.map((food) => food.product.id)).toEqual(['ciqual-banane', 'off-banane']);
  });

  it('marks Ciqual foods and producer-given products as verified, never own foods', async () => {
    const { service } = await setup();
    const served = (patch: object) =>
      service.servedProduct({ ...SKYR, verification: null, ...patch } as never, {
        ids: [],
        labels: [],
      });

    expect(served({ verification: 'PRODUCER' })).toMatchObject({
      verified: true,
      verifiedBy: 'producer',
    });
    expect(served({ source: 'CIQUAL', ciqualCode: 13005 }).verifiedBy).toBe('ciqual');
    expect(served({}).verified).toBe(false);
    expect(served({ source: 'CUSTOM', verification: 'PRODUCER' }).verified).toBe(false);
  });

  it('gives a current cached product the verification a search hit now carries', async () => {
    const { prisma, service } = await setup();
    vi.mocked(prisma.foodProduct.findMany).mockResolvedValue([
      { ...SKYR, verification: null },
    ] as never);
    vi.mocked(prisma.foodProduct.update).mockResolvedValue({
      ...SKYR,
      verification: 'PRODUCER',
    } as never);

    await service.cacheSearchResults([{ ...MAPPED_SKYR, verification: 'PRODUCER' }] as never);

    expect(prisma.foodProduct.update).toHaveBeenCalledWith({
      where: { id: SKYR.id },
      data: { verification: 'PRODUCER' },
    });
    expect(prisma.foodProduct.upsert).not.toHaveBeenCalled();
  });

  it('scores an own food from its label on every read, whatever was stored', async () => {
    const { service } = await setup();
    const granola = {
      id: 'mine',
      source: 'CUSTOM',
      kcalPer100g: 450,
      proteinPer100g: 12,
      carbsPer100g: 55,
      fatPer100g: 18,
      fiberPer100g: null,
      sugarPer100g: null,
      saltPer100g: null,
      saturatedFatPer100g: null,
      health: { score: null, scoreVersion: 1, coverage: 'none' },
    };

    const served = service.servedProduct(granola as never, { ids: ['keto'], labels: ['Cétogène'] });

    expect(served.health).toMatchObject({ coverage: 'partial', scoreVersion: 2 });
    expect(served.health?.score).toEqual(expect.any(Number));
    expect(served.health?.highlights[0]?.key).toBe('label_incomplete');
    expect(served.health?.dietFit).toEqual([
      expect.objectContaining({ diet: 'keto', status: 'incompatible' }),
    ]);
  });

  it('scores a cached Ciqual food from the bundled table, whatever was stored', async () => {
    const { service } = await setup();
    const { ciqualFoodByCode } = await import('./ciqual-search');
    const stored = {
      id: 'p-egg',
      source: 'CIQUAL',
      ciqualCode: 13005,
      carbsPer100g: 19.7,
      health: { score: 12, scoreVersion: 2, coverage: 'full' },
    };

    const served = service.servedProduct(stored as never, { ids: [], labels: [] });

    expect(served.health?.score).toBe(ciqualFoodByCode(13005)?.health.score);
  });

  it("serves a food with the athlete's diets read against it", async () => {
    const { service } = await setup();
    const served = service.servedProduct(SKYR as never, {
      ids: ['vegan', 'keto'],
      labels: ['Végétalien', 'Cétogène'],
    });

    expect(served.health?.dietFit).toEqual([
      expect.objectContaining({ diet: 'vegan', status: 'incompatible' }),
      expect.objectContaining({ diet: 'keto', status: 'compatible' }),
    ]);
  });
});
