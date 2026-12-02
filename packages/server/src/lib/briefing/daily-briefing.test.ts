import { beforeEach, describe, expect, it, vi } from 'vitest';

const findUnique = vi.fn();
const upsert = vi.fn();
const createMany = vi.fn();
const updateMany = vi.fn();
const generateText = vi.fn();
const activityCount = vi.fn();
const plannedSessionCount = vi.fn();
const buildCoachContext = vi.fn();

vi.mock('@sharpit/db/client', () => ({
  prisma: {
    dailyBriefing: {
      findUnique: (...args: unknown[]) => findUnique(...args),
      upsert,
      createMany: (...args: unknown[]) => createMany(...args),
      updateMany: (...args: unknown[]) => updateMany(...args),
    },
    activity: { count: (...args: unknown[]) => activityCount(...args) },
    plannedSession: { count: (...args: unknown[]) => plannedSessionCount(...args) },
  },
}));
vi.mock('ai', () => ({ generateText: (...args: unknown[]) => generateText(...args) }));
vi.mock('@sharpit/server/lib/queries', () => ({
  getActivities: async () => [],
  getPlannedSessions: async () => [],
}));
vi.mock('@sharpit/server/lib/coach/context/coach-context', () => ({
  buildCoachContext: (...args: unknown[]) => buildCoachContext(...args),
  formatCoachContext: () => 'context',
  invalidateCoachContext: () => undefined,
}));
vi.mock('@sharpit/server/lib/briefing/briefing-validation', () => ({
  validateBriefingContent: () => ({ valid: true }),
  buildDeterministicBriefingFallback: () => 'fallback',
}));
vi.mock('@sharpit/server/lib/privacy/consent-store', () => ({
  athleteHasAiProcessingConsent: async () => true,
}));
vi.mock('@sharpit/server/lib/access/is-pro-athlete', () => ({ isProAthlete: async () => true }));
vi.mock('@sharpit/server/lib/ai/usage', () => ({ recordAiUsage: async () => undefined }));

const { briefingStillStands, generateAndStoreDailyBriefing, isBriefingFresh } =
  await import('./daily-briefing');

describe('isBriefingFresh', () => {
  const now = new Date('2026-10-18T10:00:00Z');

  it('keeps a briefing written within the interval', () => {
    expect(isBriefingFresh(new Date('2026-10-18T09:50:00Z'), now, 15)).toBe(true);
  });

  it('regenerates one older than the interval', () => {
    expect(isBriefingFresh(new Date('2026-10-18T09:40:00Z'), now, 15)).toBe(false);
  });
});

describe('briefingStillStands', () => {
  const stored = { phaseAtGeneration: 'morning', readiness: 72 };
  const unchanged = { phase: 'morning', readiness: 72, sessionsChanged: false } as const;

  it('keeps a briefing whose phase, readiness and sessions are the ones it was written from', () => {
    expect(briefingStillStands(stored, unchanged)).toBe(true);
  });

  it('rewrites it when the day moved to another phase', () => {
    expect(briefingStillStands(stored, { ...unchanged, phase: 'afternoon' })).toBe(false);
  });

  it('rewrites it when the readiness it quoted changed', () => {
    expect(briefingStillStands(stored, { ...unchanged, readiness: 58 })).toBe(false);
  });

  it('rewrites it when a session landed or the day plan changed', () => {
    expect(briefingStillStands(stored, { ...unchanged, sessionsChanged: true })).toBe(false);
  });
});

describe('generateAndStoreDailyBriefing', () => {
  const refDate = new Date('2026-12-02T12:00:00.000Z');

  beforeEach(() => {
    findUnique.mockReset();
    upsert.mockReset();
    createMany.mockReset().mockResolvedValue({ count: 1 });
    updateMany.mockReset().mockResolvedValue({ count: 1 });
    generateText.mockReset();
    activityCount.mockReset().mockResolvedValue(0);
    plannedSessionCount.mockReset().mockResolvedValue(0);
    buildCoachContext.mockReset().mockResolvedValue({ health: { readinessToday: 72 } });
    vi.stubEnv('AI_GATEWAY_API_KEY', 'test-key');
  });

  // Every sync and every inference marked the briefing stale: 484 model calls in November 2026
  // for 30 stored briefings (ADR-168).
  it('keeps a briefing whose inputs have not changed instead of asking the model again', async () => {
    const stored = {
      athleteId: 'a1',
      content: 'Bilan',
      phaseAtGeneration: 'morning',
      readiness: 72,
      generatedAt: new Date('2026-12-02T06:00:00.000Z'),
    };
    findUnique.mockResolvedValue(stored);

    const result = await generateAndStoreDailyBriefing('a1', refDate, { keepWhileItStands: true });

    expect(result).toBe(stored);
    expect(generateText).not.toHaveBeenCalled();
    expect(upsert).not.toHaveBeenCalled();
  });

  it('asks the model again once a session landed after the briefing was written', async () => {
    findUnique.mockResolvedValue({
      athleteId: 'a1',
      content: 'Bilan',
      phaseAtGeneration: 'morning',
      readiness: 72,
      generatedAt: new Date('2026-12-02T06:00:00.000Z'),
    });
    activityCount.mockResolvedValue(1);
    generateText.mockResolvedValue({ text: 'Nouveau bilan', usage: {} });
    upsert.mockResolvedValue({ content: 'Nouveau bilan' });

    await generateAndStoreDailyBriefing('a1', refDate, { keepWhileItStands: true });

    expect(generateText).toHaveBeenCalledTimes(1);
    expect(upsert).toHaveBeenCalledTimes(1);
  });

  // Syncs that start in the same second each read the old briefing, then each paid the model:
  // 61 of the 141 calls a November replay still kept (ADR-168).
  describe('when several background calls race for the same briefing', () => {
    const stale = {
      id: 'b1',
      athleteId: 'a1',
      content: 'Bilan',
      phaseAtGeneration: 'morning',
      readiness: 72,
      generatedAt: new Date('2026-12-02T06:00:00.000Z'),
    };

    it('leaves the model to the call that claimed the rewrite', async () => {
      findUnique.mockResolvedValue(stale);
      activityCount.mockResolvedValue(1);
      updateMany.mockResolvedValue({ count: 0 });

      const result = await generateAndStoreDailyBriefing('a1', refDate, {
        keepWhileItStands: true,
      });

      expect(result).toBe(stale);
      expect(updateMany).toHaveBeenCalledWith({
        where: { id: 'b1', generatedAt: stale.generatedAt },
        data: { generatedAt: expect.any(Date) },
      });
      expect(generateText).not.toHaveBeenCalled();
      expect(upsert).not.toHaveBeenCalled();
    });

    it('leaves the first briefing of the day to the call that created it', async () => {
      findUnique.mockResolvedValue(null);
      createMany.mockResolvedValue({ count: 0 });

      await generateAndStoreDailyBriefing('a1', refDate, { keepWhileItStands: true });

      expect(createMany).toHaveBeenCalledWith({
        data: [expect.objectContaining({ athleteId: 'a1', phaseAtGeneration: null })],
        skipDuplicates: true,
      });
      expect(generateText).not.toHaveBeenCalled();
    });

    it('gives the claim back when the model fails, so the next call rewrites it', async () => {
      findUnique.mockResolvedValue(stale);
      activityCount.mockResolvedValue(1);
      generateText.mockRejectedValue(new Error('gateway down'));

      await expect(
        generateAndStoreDailyBriefing('a1', refDate, { keepWhileItStands: true }),
      ).rejects.toThrow('gateway down');

      expect(updateMany).toHaveBeenLastCalledWith({
        where: { id: 'b1', generatedAt: expect.any(Date) },
        data: { generatedAt: stale.generatedAt },
      });
    });
  });

  // A history import syncs in batches: each batch used to ask the model again (ADR-092).
  it('keeps a briefing written minutes ago instead of asking the model again', async () => {
    const stored = {
      athleteId: 'a1',
      content: 'Bilan',
      generatedAt: new Date(Date.now() - 60_000),
    };
    findUnique.mockResolvedValue(stored);

    const result = await generateAndStoreDailyBriefing('a1', new Date(), {
      minIntervalMinutes: 15,
    });

    expect(result).toBe(stored);
    expect(generateText).not.toHaveBeenCalled();
    expect(upsert).not.toHaveBeenCalled();
  });
});
