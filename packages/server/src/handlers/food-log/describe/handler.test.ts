import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const getCurrentAthleteId = vi.fn();
const isProAthlete = vi.fn();
const athleteHasAiProcessingConsent = vi.fn();
const checkRateLimits = vi.fn();
const reserveMealPhoto = vi.fn();
const releaseMealPhoto = vi.fn();
const loadMealReadingContext = vi.fn();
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
  foodDescribeAhead: { name: 'ahead hour' },
  foodDescribeAheadBurst: { name: 'ahead burst' },
}));
vi.mock('@sharpit/server/lib/rate-limit', () => ({
  checkRateLimits,
  rateLimiters,
  rateLimitJsonResponse: (result: { retryAfterSeconds: number; cause: string }) => ({
    body: { error: 'Trop de requêtes', retryAfterSeconds: result.retryAfterSeconds },
    status: result.cause === 'unavailable' ? 503 : 429,
  }),
}));
vi.mock('@sharpit/server/lib/nutrition/food-log/meal-photo-allowance', () => ({
  reserveMealPhoto,
  releaseMealPhoto,
  MEAL_PHOTO_CAP_COPY: { free: 'Cap Free', pro: 'Cap Pro' },
}));
vi.mock('@sharpit/server/lib/nutrition/food-log/meal-reading-inputs', () => ({
  loadMealReadingContext,
}));
vi.mock('@sharpit/server/lib/access/require-pro', () => ({ PRO_REQUIRED: 'pro_required' }));
/** A photo held, or refused at the cap, as the store would answer it. */
const held = (tier: 'free' | 'pro', remaining: number, reserved = true) => ({
  reserved,
  quota: quota(tier, remaining),
  member: reserved ? 'member-1' : null,
});
/** The allowance as the store would answer it. */
const quota = (tier: 'free' | 'pro', remaining: number) => ({
  tier,
  limit: tier === 'free' ? 3 : 20,
  remaining,
  window: tier === 'free' ? 'week' : 'day',
  nextAt: remaining > 0 ? null : '2026-12-24T08:00:00.000Z',
});
class FoodDescribeEmptyError extends Error {}
vi.mock('@sharpit/server/lib/nutrition/food-log/food-describe', () => ({
  describeMealFromText,
  FoodDescribeEmptyError,
  FoodDescribeUnavailableError: class FoodDescribeUnavailableError extends Error {},
}));
vi.mock('@sharpit/db/client', () => ({ prisma: {} }));
// The energy gate stays real: the alternatives of a Pro photo pass through it.
vi.mock('@sharpit/server/lib/nutrition/food-log/food-describe-resolve', async (importOriginal) => ({
  ...(await importOriginal<object>()),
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
    checkRateLimits.mockResolvedValue({ ok: true });
    reserveMealPhoto.mockImplementation(async (_id: string, tier: 'free' | 'pro') => held(tier, 1));
    loadMealReadingContext.mockResolvedValue({
      targets: { kcal: null, proteinG: null },
      eaten: { protein: 0 },
      session: null,
    });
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
    await expect(response.json()).resolves.toEqual({
      error: 'Décrire un repas est réservé à SharpIt Pro.',
      code: 'pro_required',
    });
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
      source: 'estimate',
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
      source: 'ciqual',
      product: { id: 'c1', served: true },
    });
    // Words alone: no photo allowance read, no coach reading, no confidence.
    expect(body.items[0]).not.toHaveProperty('confidence');
    expect(body).not.toHaveProperty('photoQuota');
    expect(body).not.toHaveProperty('reading');
    expect(reserveMealPhoto).not.toHaveBeenCalled();
    expect(loadMealReadingContext).not.toHaveBeenCalled();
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
      expect(reserveMealPhoto).toHaveBeenCalledWith('ath-1', 'pro');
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

    it.each([
      ['pro', true, 'Cap Pro'],
      ['free', false, 'Cap Free'],
    ] as const)(
      'answers 429 photo_cap with the quota once the %s allowance is spent',
      async (tier, isPro, error) => {
        isProAthlete.mockResolvedValue(isPro);
        reserveMealPhoto.mockResolvedValue(held(tier, 0, false));
        const { POST } = await import('./handler');
        const response = await POST(describeRequest({ photo }));

        expect(response.status).toBe(429);
        await expect(response.json()).resolves.toEqual({
          error,
          code: 'photo_cap',
          photoQuota: quota(tier, 0),
        });
        expect(describeMealFromText).not.toHaveBeenCalled();
      },
    );

    it('answers 503 and reads no photo when the allowance cannot be read', async () => {
      reserveMealPhoto.mockResolvedValue(null);
      const { POST } = await import('./handler');
      expect((await POST(describeRequest({ photo }))).status).toBe(503);
      expect(describeMealFromText).not.toHaveBeenCalled();
    });

    it('reserves one photo before the read and answers the quota left, keeping it', async () => {
      describeMealFromText.mockImplementation(async () => {
        expect(reserveMealPhoto).toHaveBeenCalledTimes(1);
        return { dishes: [{ name: 'A', items: [] }] };
      });
      const { POST } = await import('./handler');
      const response = await POST(describeRequest({ photo }));

      expect(reserveMealPhoto).toHaveBeenCalledWith('ath-1', 'pro');
      expect((await response.json()).photoQuota).toEqual(quota('pro', 1));
      expect(releaseMealPhoto).not.toHaveBeenCalled();
    });

    it.each([
      ['shows no meal', () => new FoodDescribeEmptyError('Pas de repas.'), 422],
      ['fails at the model', () => new Error('gateway refused'), 500],
    ])('gives the photo back when it %s', async (_case, failure, status) => {
      describeMealFromText.mockRejectedValue(failure());
      const logged = vi.spyOn(console, 'error').mockImplementation(() => undefined);
      const { POST } = await import('./handler');
      expect((await POST(describeRequest({ photo }))).status).toBe(status);
      expect(releaseMealPhoto).toHaveBeenCalledWith('ath-1', held('pro', 1));
      logged.mockRestore();
    });

    it('never reads the allowance for words alone, nor for a request refused earlier', async () => {
      const { POST } = await import('./handler');
      await POST(describeRequest({ description: 'Steak frites' }));
      await POST(describeRequest({ photo: 'data:image/png;base64,AAAA' }));
      athleteHasAiProcessingConsent.mockResolvedValue(false);
      await POST(describeRequest({ photo }));
      expect(reserveMealPhoto).not.toHaveBeenCalled();
    });

    it("answers 422 with the model's words when the photo shows no meal", async () => {
      describeMealFromText.mockRejectedValue(new FoodDescribeEmptyError('Pas de repas.'));
      const { POST } = await import('./handler');
      const response = await POST(describeRequest({ photo }));
      expect(response.status).toBe(422);
      await expect(response.json()).resolves.toEqual({ error: 'Pas de repas.' });
    });
  });

  describe('Free and Pro (ADR-216)', () => {
    const rice = {
      name: 'Riz',
      searchName: 'riz blanc cuit',
      grams: 200,
      kcalPer100g: 140,
      proteinPer100g: 3,
      carbsPer100g: 30,
      fatPer100g: 0.5,
    };
    const sauce = { ...rice, name: 'Sauce maison', searchName: 'zzqx', kcalPer100g: 90 };
    const riceProduct = {
      id: 'c1',
      name: 'Riz blanc, cuit, non salé',
      kcalPer100g: 145,
      proteinPer100g: 2.9,
      carbsPer100g: 31,
      fatPer100g: 0.4,
    };

    beforeEach(() => {
      describeMealFromText.mockResolvedValue({ dishes: [{ name: 'Riz', items: [rice, sauce] }] });
      resolveDescribedFoods.mockResolvedValue([
        { item: rice, product: riceProduct, match: 'generic' },
        { item: sauce, product: null, match: null },
      ]);
    });

    it('reads a photo alone for a Free athlete: sources and quota, nothing of Pro', async () => {
      isProAthlete.mockResolvedValue(false);
      const { POST } = await import('./handler');
      const response = await POST(describeRequest({ photo }));

      expect(response.status).toBe(200);
      const body = await response.json();
      expect(reserveMealPhoto).toHaveBeenCalledWith('ath-1', 'free');
      expect(body.photoQuota).toEqual(quota('free', 1));
      expect(body.items.map((item: { source: string }) => item.source)).toEqual([
        'ciqual',
        'estimate',
      ]);
      expect(body.items[0]).not.toHaveProperty('confidence');
      expect(body.items[0]).not.toHaveProperty('alternatives');
      expect(body).not.toHaveProperty('reading');
      expect(loadMealReadingContext).not.toHaveBeenCalled();
      expect(menuSearchesAllowed()).toBe(0);
    });

    it.each([
      ['words alone', { description: 'Steak frites' }],
      ['words beside a photo', { photo, description: 'Steak frites' }],
      ['a body that names nothing', {}],
    ])('refuses a Free athlete %s with pro_required', async (_case, body) => {
      isProAthlete.mockResolvedValue(false);
      const { POST } = await import('./handler');
      const response = await POST(describeRequest(body));

      expect(response.status).toBe(403);
      expect((await response.json()).code).toBe('pro_required');
      expect(reserveMealPhoto).not.toHaveBeenCalled();
      expect(describeMealFromText).not.toHaveBeenCalled();
    });

    it.each([
      ['too large', { photo: `${photo}${'A'.repeat(600_000)}` }, 400, undefined],
      ['not a JPEG', { photo: 'data:image/png;base64,AAAA' }, 400, undefined],
      [
        'too large, beside two letters',
        { photo: `${photo}${'A'.repeat(600_000)}`, description: 'ok' },
        400,
        undefined,
      ],
      [
        'too large, beside words',
        { photo: `${photo}${'A'.repeat(600_000)}`, description: 'Steak frites' },
        403,
        'pro_required',
      ],
    ])(
      'answers a Free athlete whose photo is %s for the photo, not for Pro',
      async (_case, body, status, code) => {
        isProAthlete.mockResolvedValue(false);
        const { POST } = await import('./handler');
        const response = await POST(describeRequest(body));

        expect(response.status).toBe(status);
        expect((await response.json()).code).toBe(code);
        expect(reserveMealPhoto).not.toHaveBeenCalled();
      },
    );

    it('asks a Free athlete for the AI consent too', async () => {
      isProAthlete.mockResolvedValue(false);
      athleteHasAiProcessingConsent.mockResolvedValue(false);
      const { POST } = await import('./handler');
      const response = await POST(describeRequest({ photo }));

      expect(response.status).toBe(403);
      expect(await response.json()).not.toHaveProperty('code');
      expect(describeMealFromText).not.toHaveBeenCalled();
    });

    it('gives a Pro photo each food its confidence, and alternatives only when unsure', async () => {
      const { POST } = await import('./handler');
      const body = await (await POST(describeRequest({ photo }))).json();

      // 140 kcal estimated against 145 in the table: the same food.
      expect(body.items[0]).toMatchObject({ source: 'ciqual', confidence: 'high' });
      expect(body.items[0]).not.toHaveProperty('alternatives');
      // No catalogue match and nothing in the table under that name: unsure, and no alternative.
      expect(body.items[1]).toMatchObject({ source: 'estimate', confidence: 'low' });
      expect(body.items[1]).not.toHaveProperty('alternatives');
    });

    it('offers at most two table foods beside an estimate the table can name', async () => {
      resolveDescribedFoods.mockResolvedValue([{ item: rice, product: null, match: null }]);
      const { POST } = await import('./handler');
      const body = await (await POST(describeRequest({ photo }))).json();

      expect(body.items[0].confidence).toBe('low');
      expect(body.items[0].alternatives.length).toBeGreaterThan(0);
      expect(body.items[0].alternatives.length).toBeLessThanOrEqual(2);
      expect(body.items[0].alternatives[0]).toMatchObject({ source: 'ciqual' });
    });

    it("reads the meal against the day for a Pro photo, from the served foods' totals", async () => {
      loadMealReadingContext.mockResolvedValue({
        targets: { kcal: 2350, proteinG: 150 },
        eaten: { protein: 40 },
        session: null,
      });
      const { POST } = await import('./handler');
      const body = await (await POST(describeRequest({ photo }))).json();

      // Rice 200 g from the table (290 kcal, 5.8 g) + the estimated sauce (180 kcal, 6 g).
      expect(body.reading).toEqual({
        sentences: [
          "Ce repas couvre 20 % de ta cible d'énergie du jour et 8 % de ta cible de protéines.",
          "Avec ce repas, il te reste 98 g de protéines à trouver aujourd'hui.",
        ],
      });
      expect(loadMealReadingContext).toHaveBeenCalledWith('ath-1');
    });

    it('omits the reading when nothing true can be said, or when its inputs fail to load', async () => {
      const { POST } = await import('./handler');
      expect(await (await POST(describeRequest({ photo }))).json()).not.toHaveProperty('reading');

      loadMealReadingContext.mockRejectedValue(new Error('db down'));
      const response = await POST(describeRequest({ photo }));
      expect(response.status).toBe(200);
      expect(await response.json()).not.toHaveProperty('reading');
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

  describe('followed as it is read (ADR-236)', () => {
    const bagel = {
      name: 'Bagel poulet',
      emoji: '🥯',
      searchName: 'bagel poulet',
      brand: 'Bagelstein',
      grams: 250,
      kcalPer100g: 220,
      proteinPer100g: 11,
      carbsPer100g: 25,
      fatPer100g: 8,
    };
    const partial = { dishes: [{ name: 'Bagel', items: [{ name: 'Bagel poulet', grams: 250 }] }] };
    const follow = async () => {
      const { POST } = await import('./handler');
      const request = describeRequest({ description: 'Un bagel chez Bagelstein' });
      request.headers.set('accept', 'text/event-stream, application/json');
      const response = await POST(request);
      const text = await response.text();
      const events = text
        .split('\n\n')
        .filter(Boolean)
        .map((frame) => JSON.parse(frame.slice('data: '.length)));
      return { response, events };
    };

    beforeEach(() => {
      describeMealFromText.mockImplementation(
        async ({ onPartial }: { onPartial?: (value: object) => void }) => {
          onPartial?.(partial);
          return { country: null, dishes: [{ name: 'Bagel', items: [bagel] }] };
        },
      );
    });

    it('tells the foods, then the meal, once when no menu is missing', async () => {
      resolveDescribedFoods.mockResolvedValue([{ item: bagel, product: null, match: null }]);
      const { response, events } = await follow();

      expect(response.headers.get('content-type')).toContain('text/event-stream');
      expect(events.map((event) => event.type)).toEqual(['partial', 'result']);
      expect(events[0].value).toEqual(partial);
      expect(events[1].value.items[0]).toMatchObject({ emoji: '🥯', grams: 250, kcal: 550 });
      expect(resolveDescribedFoods).toHaveBeenCalledTimes(1);
    });

    it('tells the estimate before a menu is searched, then the menu', async () => {
      const menu = { ...bagel, id: 'm1', name: 'Bagel Crispy', kcalPer100g: 300 };
      resolveDescribedFoods.mockImplementation(async (_id, _items, _country, take) =>
        take()
          ? [{ item: bagel, product: menu, match: 'menu' }]
          : [{ item: bagel, product: null, match: null }],
      );
      const { events } = await follow();

      expect(events.map((event) => event.type)).toEqual(['partial', 'result', 'result']);
      expect(events.slice(1).map((event) => event.value.items[0].source)).toEqual([
        'estimate',
        expect.not.stringMatching('estimate'),
      ]);
    });

    it('counts a read begun while the athlete writes apart from the ones they ask for', async () => {
      resolveDescribedFoods.mockResolvedValue([]);
      const { POST } = await import('./handler');
      await POST(describeRequest({ description: 'Un bagel', ahead: true }));
      await POST(describeRequest({ description: 'Un bagel' }));
      expect(checkRateLimits.mock.calls.map(([limiters]) => limiters)).toEqual([
        [rateLimiters.foodDescribeAheadBurst, rateLimiters.foodDescribeAhead],
        [rateLimiters.foodDescribeBurst, rateLimiters.foodDescribe],
      ]);
    });

    it('searches no menu for a reader who left', async () => {
      const controller = new AbortController();
      resolveDescribedFoods.mockResolvedValue([]);
      const { POST } = await import('./handler');
      await POST(describeRequest({ description: 'Un bagel', ahead: true }, controller.signal));
      controller.abort();
      expect(menuSearchesAllowed()).toBe(0);
    });

    it('ends on the refusal, with the status it stands for', async () => {
      describeMealFromText.mockRejectedValue(new FoodDescribeEmptyError('Aucun aliment.'));
      const { events } = await follow();
      expect(events).toEqual([{ type: 'error', message: 'Aucun aliment.', status: 422 }]);
    });

    it('refuses before the stream as it does without one', async () => {
      isProAthlete.mockResolvedValue(false);
      const { POST } = await import('./handler');
      const request = describeRequest({ description: 'Un bagel' });
      request.headers.set('accept', 'text/event-stream');
      expect((await POST(request)).status).toBe(403);
    });
  });
});
