import { beforeEach, describe, expect, it, vi } from 'vitest';

const { findMany, create, searchMenuItemFacts } = vi.hoisted(() => ({
  findMany: vi.fn(),
  create: vi.fn(),
  searchMenuItemFacts: vi.fn(),
}));

vi.mock('@sharpit/db/client', () => ({ prisma: { foodProduct: { findMany, create } } }));
vi.mock('./food-log-service', () => ({ customHealth: () => ({ score: 40 }) }));
vi.mock('./menu-item-facts', async (importOriginal) => ({
  menuItemPer100g: (await importOriginal<typeof import('./menu-item-facts')>()).menuItemPer100g,
  searchMenuItemFacts,
}));
vi.mock('@sharpit/server/lib/ai/usage', () => ({ recordAiUsage: vi.fn() }));

import { findMenuItem, wholeServingsGrams } from './menu-item';

const asked = {
  athleteId: 'ath-1',
  brand: "McDonald's",
  name: 'big mac',
  country: 'FR',
  fallbackGrams: 220,
};
const facts = {
  found: true,
  name: 'Big Mac',
  servingGrams: 232,
  kcal: 530,
  protein: 27,
  carbs: 42,
  fat: 27,
  sugar: null,
  saturatedFat: null,
  fiber: null,
  salt: null,
  sourceUrl: 'https://www.mcdonalds.fr/nos-produits/nos-burgers/big-mac',
};

describe('findMenuItem', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    findMany.mockResolvedValue([]);
    create.mockImplementation(async ({ data }: { data: object }) => ({ id: 'new', ...data }));
  });

  it('answers the item already read in that country without searching', async () => {
    const known = { id: 'm1', name: 'Big Mac' };
    findMany.mockResolvedValue([{ id: 'm2', name: 'Big Mac Chicken' }, known]);

    await expect(findMenuItem(asked)).resolves.toBe(known);
    expect(findMany).toHaveBeenCalledWith({
      where: {
        source: 'MENU',
        country: 'FR',
        brand: { equals: "McDonald's", mode: 'insensitive' },
      },
    });
    expect(searchMenuItemFacts).not.toHaveBeenCalled();
  });

  it('keeps what the chain publishes, with its country and its page', async () => {
    searchMenuItemFacts.mockResolvedValue(facts);

    await expect(findMenuItem(asked)).resolves.toMatchObject({
      source: 'MENU',
      name: 'Big Mac',
      brand: "McDonald's",
      country: 'FR',
      sourceUrl: facts.sourceUrl,
      servingGrams: 232,
      kcalPer100g: 228,
      health: { score: 40 },
    });
  });

  it('stores nothing when the chain publishes nothing', async () => {
    searchMenuItemFacts.mockResolvedValue(null);

    await expect(findMenuItem(asked)).resolves.toBeNull();
    expect(create).not.toHaveBeenCalled();
  });

  it('stores nothing when the search fails', async () => {
    searchMenuItemFacts.mockRejectedValue(new Error('timeout'));

    await expect(findMenuItem(asked)).resolves.toBeNull();
  });
});

describe('wholeServingsGrams', () => {
  it.each([
    [430, 232, 464],
    [200, 232, 232],
    [40, 232, 232],
    [300, null, 300],
  ])('reads %i g of a %s g serving as %i g', (described, serving, expected) => {
    expect(wholeServingsGrams(described, serving)).toBe(expected);
  });
});
