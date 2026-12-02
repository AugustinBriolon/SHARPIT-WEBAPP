import { describe, expect, it, vi, beforeEach } from 'vitest';

const findUniqueMock = vi.fn();
const findManyMock = vi.fn();

vi.mock('@sharpit/db/client', () => ({
  prisma: {
    athleteProfile: { findUnique: (...args: unknown[]) => findUniqueMock(...args) },
    aiUsageEvent: { findMany: (...args: unknown[]) => findManyMock(...args) },
  },
}));

const HOUR_MS = 60 * 60 * 1000;
const GEMINI = 'google/gemini-3-flash';

/** A coach call that cost `usd`, `hoursAgo` hours ago: fresh Gemini input at 0.50 $ per million. */
function spent(usd: number, hoursAgo: number) {
  return {
    createdAt: new Date(Date.now() - hoursAgo * HOUR_MS),
    model: GEMINI,
    inputTokens: Math.round(usd / 0.000_000_5),
    outputTokens: 0,
    cacheReadTokens: 0,
  };
}

async function importModule() {
  vi.stubEnv('NODE_ENV', 'production');
  vi.resetModules();
  return await import('./ai-budget');
}

describe('ensureFreeAiBudget', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.unstubAllEnvs();
  });

  it('bypasses the Free budget entirely in local development', async () => {
    vi.stubEnv('NODE_ENV', 'development');
    vi.resetModules();
    const { ensureFreeAiBudget } = await import('./ai-budget');

    const status = await ensureFreeAiBudget('athlete-1');

    expect(status).toEqual({
      allowed: true,
      isPro: true,
      warning: false,
      retryAfterSeconds: null,
    });
    expect(findUniqueMock).not.toHaveBeenCalled();
    expect(findManyMock).not.toHaveBeenCalled();
  });

  it('allows a Pro athlete under the daily ceiling', async () => {
    findUniqueMock.mockResolvedValue({ tier: 'PRO' });
    findManyMock.mockResolvedValue([spent(0.05, 3)]);
    const { ensureFreeAiBudget } = await importModule();

    const status = await ensureFreeAiBudget('athlete-1');

    expect(status).toEqual({ allowed: true, isPro: true, warning: false, retryAfterSeconds: null });
  });

  it('blocks a Pro athlete once the daily ceiling is spent, until the oldest call ages out', async () => {
    findUniqueMock.mockResolvedValue({ tier: 'PRO' });
    findManyMock.mockResolvedValue([spent(0.22, 20), spent(0.05, 5)]);
    const { ensureFreeAiBudget } = await importModule();

    const status = await ensureFreeAiBudget('athlete-1');

    expect(status.allowed).toBe(false);
    expect(status.isPro).toBe(true);
    // ~4h left before the 20h-old call leaves the 24h window.
    expect(status.retryAfterSeconds).toBeGreaterThan(3 * 60 * 60);
    expect(status.retryAfterSeconds).toBeLessThanOrEqual(4 * 60 * 60 + 5);
  });

  // The coach's prompt is mostly served from the cache, ten times cheaper than fresh input: a
  // token count charged it at full price (ADR-169).
  it('charges cached input at the cache price, not as fresh tokens', async () => {
    findUniqueMock.mockResolvedValue({ tier: 'PRO' });
    findManyMock.mockResolvedValue([
      {
        createdAt: new Date(Date.now() - HOUR_MS),
        model: GEMINI,
        inputTokens: 2_000_000,
        outputTokens: 0,
        cacheReadTokens: 2_000_000,
      },
    ]);
    const { ensureFreeAiBudget } = await importModule();

    const status = await ensureFreeAiBudget('athlete-1');

    // 2 M cached tokens cost 0.10 $: under the 0.25 $ ceiling.
    expect(status.allowed).toBe(true);
  });

  it('allows a FREE athlete under the rolling 24h budget', async () => {
    findUniqueMock.mockResolvedValue({ tier: 'FREE' });
    findManyMock.mockResolvedValue([spent(0.01, 2)]);
    const { ensureFreeAiBudget } = await importModule();

    const status = await ensureFreeAiBudget('athlete-1');

    expect(status).toEqual({
      allowed: true,
      isPro: false,
      warning: false,
      retryAfterSeconds: null,
    });
  });

  it('blocks a FREE athlete once the rolling 24h budget is spent, with a real wait time', async () => {
    findUniqueMock.mockResolvedValue({ tier: 'FREE' });
    findManyMock.mockResolvedValue([spent(0.04, 20), spent(0.02, 5)]);
    const { ensureFreeAiBudget } = await importModule();

    const status = await ensureFreeAiBudget('athlete-1');

    expect(status.allowed).toBe(false);
    expect(status.warning).toBe(false);
    expect(status.retryAfterSeconds).toBeGreaterThan(3 * 60 * 60);
    expect(status.retryAfterSeconds).toBeLessThanOrEqual(4 * 60 * 60 + 5);
  });

  it('treats a missing profile as FREE with no usage yet', async () => {
    findUniqueMock.mockResolvedValue(null);
    findManyMock.mockResolvedValue([]);
    const { ensureFreeAiBudget } = await importModule();

    const status = await ensureFreeAiBudget('athlete-1');

    expect(status).toEqual({
      allowed: true,
      isPro: false,
      warning: false,
      retryAfterSeconds: null,
    });
  });

  it('warns a FREE athlete who is still allowed but close to the rolling budget', async () => {
    findUniqueMock.mockResolvedValue({ tier: 'FREE' });
    findManyMock.mockResolvedValue([spent(0.042, 2)]);
    const { ensureFreeAiBudget } = await importModule();

    const status = await ensureFreeAiBudget('athlete-1');

    expect(status).toEqual({ allowed: true, isPro: false, warning: true, retryAfterSeconds: null });
  });

  it('warns a Pro athlete approaching the daily ceiling', async () => {
    findUniqueMock.mockResolvedValue({ tier: 'PRO' });
    findManyMock.mockResolvedValue([spent(0.21, 2)]);
    const { ensureFreeAiBudget } = await importModule();

    const status = await ensureFreeAiBudget('athlete-1');

    expect(status).toEqual({ allowed: true, isPro: true, warning: true, retryAfterSeconds: null });
  });

  it('reads only coach calls of a rolling 24h window, not a calendar day', async () => {
    findUniqueMock.mockResolvedValue({ tier: 'FREE' });
    findManyMock.mockResolvedValue([]);
    const { ensureFreeAiBudget } = await importModule();

    const before = Date.now();
    await ensureFreeAiBudget('athlete-1');
    const after = Date.now();

    const call = findManyMock.mock.calls[0][0] as {
      where: { feature: string; createdAt: { gte: Date } };
    };
    // Narrative analysis has its own gate and must not count here.
    expect(call.where.feature).toBe('coach');
    const gteMs = call.where.createdAt.gte.getTime();
    expect(gteMs).toBeGreaterThanOrEqual(before - 24 * HOUR_MS);
    expect(gteMs).toBeLessThanOrEqual(after - 24 * HOUR_MS);
  });
});

describe('coachQuota', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.unstubAllEnvs();
  });

  it('counts what is left of a Pro budget in questions', async () => {
    findUniqueMock.mockResolvedValue({ tier: 'PRO' });
    findManyMock.mockResolvedValue([spent(0.05, 3)]);
    const { coachQuota } = await importModule();

    const quota = await coachQuota('athlete-1');

    expect(quota).toEqual({
      isPro: true,
      dailyQuestions: 25,
      remainingQuestions: 20,
      usedRatio: expect.closeTo(0.2, 6),
      retryAfterSeconds: null,
    });
  });

  it('gives a Free athlete no coach questions: the coach is Pro-only (ADR-097)', async () => {
    findUniqueMock.mockResolvedValue({ tier: 'FREE' });
    findManyMock.mockResolvedValue([]);
    const { coachQuota } = await importModule();

    const quota = await coachQuota('athlete-1');

    expect(quota).toEqual({
      isPro: false,
      dailyQuestions: 0,
      remainingQuestions: 0,
      usedRatio: 1,
      retryAfterSeconds: null,
    });
  });
});
