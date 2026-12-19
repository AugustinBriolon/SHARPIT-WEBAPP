import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const getCurrentAthleteId = vi.fn();
const isProAthlete = vi.fn();
const athleteHasAiProcessingConsent = vi.fn();
const checkRateLimit = vi.fn();
const checkRateLimits = vi.fn();
const describeMealFromText = vi.fn();
const resolveDescribedFoods = vi.fn();
const loadDeclaredDiet = vi.fn();
const servedProduct = vi.fn((product: object) => ({ ...product, served: true }));

vi.mock('@sharpit/server/lib/auth/current-athlete', () => ({ getCurrentAthleteId }));
vi.mock('@sharpit/server/lib/access/is-pro-athlete', () => ({ isProAthlete }));
vi.mock('@sharpit/server/lib/privacy/consent-store', () => ({ athleteHasAiProcessingConsent }));
const rateLimiters = vi.hoisted(() => ({
  foodDescribe: { name: 'hour' },
  foodDescribeBurst: { name: 'burst' },
  foodPhoto: { name: 'photo' },
}));
vi.mock('@sharpit/server/lib/rate-limit', () => ({
  checkRateLimit,
  checkRateLimits,
  rateLimiters,
  rateLimitJsonResponse: (result: { retryAfterSeconds: number }, limitedError?: string) => ({
    body: {
      error: limitedError ?? 'Trop de requêtes',
      retryAfterSeconds: result.retryAfterSeconds,
    },
    status: 429,
  }),
}));
class FoodDescribeEmptyError extends Error {}
vi.mock('@sharpit/server/lib/nutrition/food-log/food-describe', () => ({
  describeMealFromText,
  FoodDescribeEmptyError,
  FoodDescribeUnavailableError: class FoodDescribeUnavailableError extends Error {},
}));
vi.mock('@sharpit/db/client', () => ({ prisma: {} }));
vi.mock('@sharpit/server/lib/nutrition/food-log/food-describe-resolve', () => ({
  resolveDescribedFoods,
}));
vi.mock('@sharpit/server/lib/nutrition/analysis/nutrition-analysis-inputs', () => ({
  loadDeclaredDiet,
}));
vi.mock('@sharpit/server/lib/nutrition/food-log/food-log-service', () => ({
  servedProduct,
}));

describe('POST /api/v1/food-log/describe', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    getCurrentAthleteId.mockResolvedValue('ath-1');
    isProAthlete.mockResolvedValue(true);
    athleteHasAiProcessingConsent.mockResolvedValue(true);
    checkRateLimit.mockResolvedValue({ ok: true });
    checkRateLimits.mockResolvedValue({ ok: true });
    loadDeclaredDiet.mockResolvedValue({ vegetarian: false, vegan: false });
  });

  it('returns 403 when the athlete is not Pro', async () => {
    isProAthlete.mockResolvedValue(false);
    const { POST } = await import('./handler');
    const response = await POST(
      new NextRequest('http://localhost/api/v1/food-log/describe', {
        method: 'POST',
        body: JSON.stringify({ description: 'Steak frites et salade verte' }),
      }),
    );
    expect(response.status).toBe(403);
    expect(describeMealFromText).not.toHaveBeenCalled();
  });

  it('returns estimated macros when no product matched', async () => {
    const item = {
      name: 'Faux-filet',
      searchName: 'faux-filet',
      grams: 300,
      kcalPer100g: 200,
      proteinPer100g: 25,
      carbsPer100g: 0,
      fatPer100g: 10,
    };
    describeMealFromText.mockResolvedValue({ dishes: [{ name: 'Faux-filet', items: [item] }] });
    resolveDescribedFoods.mockResolvedValue([{ item, product: null, match: null }]);
    const { POST } = await import('./handler');
    const response = await POST(
      new NextRequest('http://localhost/api/v1/food-log/describe', {
        method: 'POST',
        body: JSON.stringify({ description: 'Faux-filet 300 g avec frites' }),
      }),
    );
    expect(response.status).toBe(200);
    const served = {
      name: 'Faux-filet',
      grams: 300,
      kcal: 600,
      protein: 75,
      carbs: 0,
      fat: 30,
      per100g: { kcal: 200, protein: 25, carbs: 0, fat: 10 },
      product: null,
      match: null,
    };
    await expect(response.json()).resolves.toEqual({
      dishes: [{ name: 'Faux-filet', items: [served] }],
      items: [served],
    });
  });

  it.each([
    ['the place the athlete names', 'US', 'fr', 'US'],
    ["else the phone's region", null, 'gb', 'GB'],
    ['else France', null, 'not a country', 'FR'],
  ])('reads a menu in %s', async (_case, described, sent, expected) => {
    describeMealFromText.mockResolvedValue({
      country: described,
      dishes: [{ name: 'A', items: [] }],
    });
    resolveDescribedFoods.mockResolvedValue([]);
    const { POST } = await import('./handler');
    await POST(
      new NextRequest('http://localhost/api/v1/food-log/describe', {
        method: 'POST',
        body: JSON.stringify({ description: 'Un Big Mac', country: sent }),
      }),
    );
    expect(resolveDescribedFoods).toHaveBeenCalledWith('ath-1', [], expected, expect.any(Function));
  });

  it('answers each dish with its own foods, and the same foods flat', async () => {
    const food = (name: string) => ({
      name,
      searchName: name,
      grams: 100,
      kcalPer100g: 100,
      proteinPer100g: 5,
      carbsPer100g: 10,
      fatPer100g: 4,
    });
    describeMealFromText.mockResolvedValue({
      dishes: [
        { name: 'Œuf mayonnaise', items: [food('Œuf dur'), food('Mayonnaise')] },
        { name: 'Lasagnes bolognaise', items: [food('Lasagnes')] },
        { name: 'Mousse au chocolat', items: [food('Mousse au chocolat')] },
      ],
    });
    resolveDescribedFoods.mockImplementation(async (_athleteId: string, items: object[]) =>
      items.map((item) => ({ item, product: null, match: null })),
    );
    const { POST } = await import('./handler');
    const response = await POST(
      new NextRequest('http://localhost/api/v1/food-log/describe', {
        method: 'POST',
        body: JSON.stringify({
          description: 'Un œuf mayo en entrée, des lasagnes et une mousse au chocolat',
        }),
      }),
    );
    const body = await response.json();
    expect(body.dishes.map((dish: { name: string }) => dish.name)).toEqual([
      'Œuf mayonnaise',
      'Lasagnes bolognaise',
      'Mousse au chocolat',
    ]);
    expect(body.dishes.map((dish: { items: unknown[] }) => dish.items.length)).toEqual([2, 1, 1]);
    expect(body.items.map((item: { name: string }) => item.name)).toEqual([
      'Œuf dur',
      'Mayonnaise',
      'Lasagnes',
      'Mousse au chocolat',
    ]);
  });

  it('returns the matched product and catalog macros when resolved', async () => {
    const item = {
      name: 'brocolis',
      searchName: 'brocoli',
      grams: 200,
      kcalPer100g: 35,
      proteinPer100g: 3,
      carbsPer100g: 4,
      fatPer100g: 0.5,
    };
    const product = {
      id: 'c1',
      name: 'Brocoli, cru',
      brand: null,
      source: 'CIQUAL',
      kcalPer100g: 34,
      proteinPer100g: 2.8,
      carbsPer100g: 6.6,
      fatPer100g: 0.4,
    };
    describeMealFromText.mockResolvedValue({ dishes: [{ name: 'Brocolis', items: [item] }] });
    resolveDescribedFoods.mockResolvedValue([{ item, product, match: 'generic' }]);
    const { POST } = await import('./handler');
    const response = await POST(
      new NextRequest('http://localhost/api/v1/food-log/describe', {
        method: 'POST',
        body: JSON.stringify({ description: 'Brocolis vapeur 200 g' }),
      }),
    );
    expect(response.status).toBe(200);
    const body = await response.json();
    expect(body.items[0]).toMatchObject({
      name: 'Brocoli, cru',
      grams: 200,
      kcal: 68,
      protein: 5.6,
      carbs: 13.2,
      fat: 0.8,
      match: 'generic',
      product: { id: 'c1', served: true },
    });
  });

  const photo = 'data:image/jpeg;base64,AAAA';
  const describeRequest = (body: unknown, signal?: AbortSignal) =>
    new NextRequest('http://localhost/api/v1/food-log/describe', {
      method: 'POST',
      body: JSON.stringify(body),
      signal,
    });
  /** The allowance the handler gave the resolver, drained: how many web searches it holds. */
  const menuSearchesAllowed = () => {
    const take = resolveDescribedFoods.mock.calls[0]?.[3] as () => boolean;
    let searches = 0;
    while (take() && searches < 100) {
      searches += 1;
    }
    return searches;
  };

  describe('photo (ADR-215)', () => {
    beforeEach(() => {
      describeMealFromText.mockResolvedValue({ dishes: [{ name: 'A', items: [] }] });
      resolveDescribedFoods.mockResolvedValue([]);
    });

    it('reads a photo alone, with the request signal, and pays for no menu search', async () => {
      const controller = new AbortController();
      const { POST } = await import('./handler');
      const response = await POST(describeRequest({ photo }, controller.signal));

      expect(response.status).toBe(200);
      const sent = describeMealFromText.mock.calls[0]?.[0];
      expect(sent).toMatchObject({ athleteId: 'ath-1', description: undefined, photo });
      expect(sent.abortSignal).toBeInstanceOf(AbortSignal);
      expect(checkRateLimit).toHaveBeenCalledWith(rateLimiters.foodPhoto, 'ath-1', {
        failClosed: true,
      });
      expect(menuSearchesAllowed()).toBe(0);
    });

    it('allows two menu searches for the whole request once words name the meal', async () => {
      describeMealFromText.mockResolvedValue({
        dishes: [
          { name: 'A', items: [] },
          { name: 'B', items: [] },
        ],
      });
      const { POST } = await import('./handler');
      await POST(describeRequest({ photo, description: 'Deux Big Mac chez McDo' }));

      // One allowance shared by every dish, not two each.
      const [first, second] = resolveDescribedFoods.mock.calls;
      expect(first?.[3]).toBe(second?.[3]);
      expect(menuSearchesAllowed()).toBe(2);
    });

    it("answers 429 with its own words once the day's photos are spent", async () => {
      checkRateLimit.mockResolvedValue({ ok: false, cause: 'limited', retryAfterSeconds: 3600 });
      const { POST } = await import('./handler');
      const response = await POST(describeRequest({ photo }));

      expect(response.status).toBe(429);
      expect((await response.json()).error).toBe(
        "Tu as atteint la limite de photos pour aujourd'hui. Décris ton repas en quelques mots.",
      );
      expect(describeMealFromText).not.toHaveBeenCalled();
    });

    it('never reads the photo cap for words alone, nor for a request refused earlier', async () => {
      const { POST } = await import('./handler');
      await POST(describeRequest({ description: 'Steak frites' }));
      isProAthlete.mockResolvedValue(false);
      await POST(describeRequest({ photo }));
      await POST(describeRequest({ photo: 'data:image/png;base64,AAAA' }));
      expect(checkRateLimit).not.toHaveBeenCalled();
    });

    it("answers 422 with the model's words when the photo shows no meal", async () => {
      describeMealFromText.mockRejectedValue(new FoodDescribeEmptyError('Pas de repas.'));
      const { POST } = await import('./handler');
      const response = await POST(describeRequest({ photo }));
      expect(response.status).toBe(422);
      await expect(response.json()).resolves.toEqual({ error: 'Pas de repas.' });
    });
  });

  describe('guards', () => {
    it('checks the burst and hourly limits for every describe, and answers their refusal', async () => {
      checkRateLimits.mockResolvedValue({ ok: false, cause: 'limited', retryAfterSeconds: 12 });
      const { POST } = await import('./handler');
      const response = await POST(describeRequest({ description: 'Steak frites' }));

      expect(checkRateLimits).toHaveBeenCalledWith(
        [rateLimiters.foodDescribeBurst, rateLimiters.foodDescribe],
        'ath-1',
        { failClosed: true },
      );
      expect(response.status).toBe(429);
      expect(describeMealFromText).not.toHaveBeenCalled();
    });

    it('answers 401 before any other read', async () => {
      getCurrentAthleteId.mockRejectedValue(new Error('no session'));
      const { POST } = await import('./handler');
      expect((await POST(describeRequest({ photo }))).status).toBe(401);
      expect(checkRateLimits).not.toHaveBeenCalled();
      expect(isProAthlete).not.toHaveBeenCalled();
    });

    it('refuses a body with neither words nor a photo', async () => {
      const { POST } = await import('./handler');
      expect((await POST(describeRequest({ description: 'ab' }))).status).toBe(400);
      expect((await POST(describeRequest({}))).status).toBe(400);
    });

    it('logs the name and message of a failure, never the error itself', async () => {
      const failure = Object.assign(new Error('gateway refused'), {
        requestBodyValues: { photo },
      });
      describeMealFromText.mockRejectedValue(failure);
      const logged = vi.spyOn(console, 'error').mockImplementation(() => undefined);
      const { POST } = await import('./handler');
      const response = await POST(describeRequest({ photo }));

      expect(response.status).toBe(500);
      expect(JSON.stringify(logged.mock.calls)).not.toContain('AAAA');
      expect(logged.mock.calls[0]?.[1]).toMatchObject({
        name: 'Error',
        message: 'gateway refused',
      });
      logged.mockRestore();
    });
  });
});
