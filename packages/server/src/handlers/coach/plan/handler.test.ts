import { describe, expect, it, vi, beforeEach, beforeAll } from 'vitest';
import { NextResponse } from 'next/server';
import { consumeCoachProgressStream } from '@sharpit/app/lib/coach/chat/transcript/coach-progress-stream';
import type { PlanPayload } from './handler';
import { decisionState, physicalHealthData } from '@sharpit/server/lib/plan-gate/test-fixtures';
import { prePushRoom } from '@sharpit/shared/test-timeouts';

vi.mock('@sharpit/server/lib/ai', () => ({
  COACH_MODEL: 'mock-model',
  COACH_STRUCTURED_MODEL: 'mock-structured-model',
  COACH_REASONING_LEVEL: { structured: 'medium', plan: 'low' },
  coachGatewayOptions: {},
  coachStructuredGatewayOptions: {},
  isCoachConfigured: () => true,
}));

vi.mock('@sharpit/server/lib/athlete-time-zone', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@sharpit/server/lib/athlete-time-zone')>();
  return {
    ...actual,
    athleteTodayStart: vi.fn(async () => actual.todayStartIn('Europe/Paris', new Date())),
  };
});

vi.mock('@sharpit/server/lib/auth/current-athlete', () => ({
  getCurrentAthleteId: vi.fn().mockResolvedValue('default'),
}));

vi.mock('@sharpit/server/lib/rate-limit', () => ({
  checkRateLimit: vi.fn().mockResolvedValue({ ok: true }),
  rateLimitJsonResponse: vi.fn((result) => ({
    body: { error: 'limited', retryAfterSeconds: result.retryAfterSeconds },
    status: result.cause === 'unavailable' ? 503 : 429,
  })),
  rateLimiters: { coachPlan: {} },
}));

vi.mock('@sharpit/server/lib/coach/context/coach-context', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@sharpit/server/lib/coach/context/coach-context')>()),
  buildCoachContext: vi.fn().mockResolvedValue({
    trainingZones: [],
    load: { weeklyLoad: 0 },
    health: { readinessToday: null },
  }),
  formatCoachContext: () => 'mock coach context',
}));

vi.mock('@sharpit/server/lib/travel-context/service', () => ({
  listRestrictionsOverlapping: vi.fn().mockResolvedValue([]),
}));

vi.mock('@sharpit/server/lib/health/activity-status-days', () => ({
  getActivityStatusDaysDb: vi.fn().mockResolvedValue([]),
}));
vi.mock('@sharpit/server/lib/health/activity-status-service', () => ({
  getActivityStatusStoreDb: vi
    .fn()
    .mockResolvedValue({ status: 'active', retention: { kind: 'until_modified' } }),
}));

vi.mock('@sharpit/server/lib/queries/health-grounds', () => ({
  getHealthGrounds: vi.fn().mockResolvedValue([]),
  getHealthCheckins: vi.fn().mockResolvedValue([]),
}));

vi.mock('@sharpit/server/lib/integrations/google/google-sync', () => ({
  getUpcomingBusy: vi.fn().mockResolvedValue([]),
  getGoogleAccount: vi.fn().mockResolvedValue(null),
}));

vi.mock('@sharpit/server/lib/integrations/source-prefs-store', async () => {
  const { emptySourcePrefs } = await import('@sharpit/app/lib/integrations/source-prefs');
  return {
    loadResolvedSourcePrefs: vi.fn().mockResolvedValue(emptySourcePrefs()),
  };
});

vi.mock('@sharpit/server/lib/queries', () => ({
  getGoalById: vi.fn().mockResolvedValue(null),
  getActivitiesList: vi.fn().mockResolvedValue([]),
  getPlannedSessions: vi.fn().mockResolvedValue([]),
  getPlannedSessionsForCoach: vi.fn().mockResolvedValue([]),
  getEnduranceLogForEngine: vi.fn().mockResolvedValue([]),
  getFeltEfforts: vi.fn().mockResolvedValue([]),
  getGoals: vi.fn().mockResolvedValue([]),
  getActiveTrainingPlan: vi.fn().mockResolvedValue(null),
  getAthleteProfile: vi.fn().mockResolvedValue(null),
  getTrainingZoneNotes: vi.fn().mockResolvedValue([]),
}));

vi.mock('@sharpit/server/lib/strength/exercise-history', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  loadLiftDays: vi.fn(async () => []),
  loadStrengthBestKg: vi.fn(async () => ({})),
}));

vi.mock('@sharpit/server/lib/training/pmc/pmc-server', () => ({
  loadAthletePmcAnchor: vi.fn().mockResolvedValue(null),
  loadDailyTrainingStressEntries: vi.fn().mockResolvedValue([]),
}));

vi.mock('@sharpit/server/lib/athlete-state/snapshot-service', () => ({
  getOrBuildAthleteSnapshot: vi.fn(),
}));

vi.mock('@sharpit/server/lib/decision-memory/repository', () => ({
  createCoachingDecision: vi.fn().mockResolvedValue({ id: 'mock-decision-id' }),
  findRecentEvaluatedOutcomes: vi.fn().mockResolvedValue([]),
}));

// Mocked wholesale — ai-budget.ts imports @/lib/prisma, which must not run here.
// withAiBudgetWarningHeader/aiBudgetResponseBody are trivial, so re-implementing
// them stays truthful without importActual pulling prisma init back in.
vi.mock('@sharpit/server/lib/access/ai-budget', () => ({
  ensureFreeAiBudget: vi
    .fn()
    .mockResolvedValue({ allowed: true, isPro: false, warning: false, retryAfterSeconds: null }),
  aiBudgetResponseBody: (retryAfterSeconds: number) => ({
    error: 'quota_exceeded',
    retryAfterSeconds,
  }),
  withAiBudgetWarningHeader: (headers: Record<string, string>, warning: boolean) =>
    warning ? { ...headers, 'X-Ai-Budget-Warning': '1' } : headers,
  RETRY_AFTER_HEADER: 'Retry-After',
}));

vi.mock('@sharpit/server/lib/privacy/consent-store', () => ({
  requireAiProcessingConsent: vi.fn().mockResolvedValue(null),
  athleteHasAiProcessingConsent: vi.fn().mockResolvedValue(true),
}));

async function importRoute() {
  return await import('./handler');
}

vi.mock('@sharpit/server/lib/access/require-pro', () => ({
  PRO_REQUIRED: 'pro_required',
  requirePro: vi.fn().mockResolvedValue(null),
}));

describe('POST /api/coach/plan', () => {
  beforeEach(async () => {
    vi.clearAllMocks();
    const { requireAiProcessingConsent } =
      await import('@sharpit/server/lib/privacy/consent-store');
    vi.mocked(requireAiProcessingConsent).mockResolvedValue(null);
  });

  // The route's cold import pulls the coach's whole graph; under a loaded pre-push run it passed
  // the 40 s hook default, so it gets the room the first import needs.
  beforeAll(async () => {
    await importRoute();
  }, prePushRoom(120_000));

  it('carries the near-limit warning header when the budget check flags one', async () => {
    const { ensureFreeAiBudget } = await import('@sharpit/server/lib/access/ai-budget');
    const { getOrBuildAthleteSnapshot } =
      await import('@sharpit/server/lib/athlete-state/snapshot-service');

    vi.mocked(ensureFreeAiBudget).mockResolvedValueOnce({
      allowed: true,
      isPro: false,
      warning: true,
      retryAfterSeconds: null,
    });
    vi.mocked(getOrBuildAthleteSnapshot).mockResolvedValue({
      snapshotId: 'snap-3',
      confidence: 0.8,
      decision: decisionState(),
      physicalHealth: physicalHealthData(),
      fatigue: { trainingCapacity: 'FULL' },
      todaysDecision: 'TRAIN_SMART',
    } as never);

    const { POST } = await importRoute();
    const response = await POST(
      new Request('http://localhost/api/coach/plan', {
        method: 'POST',
        body: JSON.stringify({ days: 7 }),
      }),
    );

    expect(response.headers.get('X-Ai-Budget-Warning')).toBe('1');
  });

  it('answers 402 with a Retry-After header once the budget is exhausted', async () => {
    const { ensureFreeAiBudget } = await import('@sharpit/server/lib/access/ai-budget');

    vi.mocked(ensureFreeAiBudget).mockResolvedValueOnce({
      allowed: false,
      isPro: false,
      warning: false,
      retryAfterSeconds: 5_400,
    });

    const { POST } = await importRoute();
    const response = await POST(
      new Request('http://localhost/api/coach/plan', {
        method: 'POST',
        body: JSON.stringify({ days: 7 }),
      }),
    );
    const body = await response.json();

    expect(response.status).toBe(402);
    expect(response.headers.get('Retry-After')).toBe('5400');
    expect(body.retryAfterSeconds).toBe(5_400);
  });
});

describe('POST /api/coach/plan · Pro (ADR-097)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('opens the onboarding preview to the gate, and stops a Free athlete before the coach', async () => {
    const { requirePro } = await import('@sharpit/server/lib/access/require-pro');
    vi.mocked(requirePro).mockResolvedValueOnce(
      NextResponse.json({ error: 'pro_required' }, { status: 403 }),
    );

    const { POST } = await importRoute();
    const response = await POST(
      new Request('http://localhost/api/coach/plan', {
        method: 'POST',
        body: JSON.stringify({ days: 7 }),
      }),
    );

    expect(response.status).toBe(403);
    expect(await response.json()).toEqual({ error: 'pro_required' });
    expect(requirePro).toHaveBeenCalledWith(expect.any(String), {
      allowOnboardingPreview: true,
      allowFreeWeek: true,
    });
  });
});

describe('POST /api/coach/plan with the week engine', () => {
  beforeEach(async () => {
    vi.clearAllMocks();
    const { requireAiProcessingConsent } =
      await import('@sharpit/server/lib/privacy/consent-store');
    vi.mocked(requireAiProcessingConsent).mockResolvedValue(null);
  });

  it('reads the athlete as they are today when the week starts on a later day', async () => {
    const { getOrBuildAthleteSnapshot } =
      await import('@sharpit/server/lib/athlete-state/snapshot-service');

    vi.mocked(getOrBuildAthleteSnapshot).mockClear();
    vi.mocked(getOrBuildAthleteSnapshot).mockResolvedValue({
      snapshotId: 'snap-future',
      confidence: 0.8,
      decision: decisionState(),
      physicalHealth: physicalHealthData(),
      fatigue: { trainingCapacity: 'FULL' },
      todaysDecision: 'TRAIN_SMART',
    } as never);

    // A day still to come has no night behind it: its reading would pass for low confidence.
    const nextWeek = new Date(Date.now() + 7 * 86_400_000).toISOString().slice(0, 10);
    const { POST } = await importRoute();
    const response = await POST(
      new Request('http://localhost/api/coach/plan', {
        method: 'POST',
        body: JSON.stringify({ days: 7, startDate: nextWeek }),
      }),
    );
    await consumeCoachProgressStream<PlanPayload, unknown>(response);

    expect(response.status).toBe(200);
    const readDays = vi.mocked(getOrBuildAthleteSnapshot).mock.calls.map(([, day]) => day);
    expect(readDays.length).toBeGreaterThan(0);
    expect(readDays).not.toContain(nextWeek);
  });
  it('persists a CoachingDecision with the exact proposal, gate result, and frozen snapshot context', async () => {
    const { getOrBuildAthleteSnapshot } =
      await import('@sharpit/server/lib/athlete-state/snapshot-service');
    const { createCoachingDecision } =
      await import('@sharpit/server/lib/decision-memory/repository');

    vi.mocked(getOrBuildAthleteSnapshot).mockResolvedValue({
      snapshotId: 'snap-3',
      confidence: 0.9,
      decision: decisionState(),
      physicalHealth: physicalHealthData(),
      fatigue: { trainingCapacity: 'FULL' },
      todaysDecision: 'TRAIN_SMART',
    } as never);

    const { POST } = await importRoute();
    // The route answers with a stream: the Gate and the decision writes only run
    // once it is drained, so consume it before asserting on the side effects.
    await consumeCoachProgressStream(
      await POST(
        new Request('http://localhost/api/coach/plan', {
          method: 'POST',
          body: JSON.stringify({ days: 7 }),
        }),
      ),
    );

    const { calls } = vi.mocked(createCoachingDecision).mock;
    expect(calls.length).toBeGreaterThan(0);
    const [[, call]] = calls;
    expect(call.source).toBe('PLAN_GENERATOR');
    expect(call.gateResult.status).not.toBe('REJECTED');
    expect(call.snapshotIdAtRecommendation).toBe('snap-3');
    expect(call.snapshotContext.overallVerdict).toBe('TRAIN_SMART');
  });
  it('builds the week without the model, every session through the Gate', async () => {
    const { getOrBuildAthleteSnapshot } =
      await import('@sharpit/server/lib/athlete-state/snapshot-service');
    vi.mocked(getOrBuildAthleteSnapshot).mockResolvedValue({
      snapshotId: 'snap-1',
      confidence: 0.8,
      decision: decisionState(),
      physicalHealth: physicalHealthData(),
      fatigue: { trainingCapacity: 'FULL' },
    } as never);

    const { POST } = await importRoute();
    const response = await POST(
      new Request('http://localhost/api/coach/plan', {
        method: 'POST',
        body: JSON.stringify({ days: 7 }),
      }),
    );
    const body = await consumeCoachProgressStream<PlanPayload, unknown>(response);

    expect(response.status).toBe(200);
    expect(body.sessions.length).toBeGreaterThan(0);
    expect(body.gate.sessions.every((session) => session.status !== 'REJECTED')).toBe(true);
    for (const session of body.sessions) {
      expect(session.breakdown.steps.length).toBeGreaterThan(0);
      expect(typeof session.key).toBe('boolean');
      expect(session.decisionId).toBeTruthy();
    }
  });
});
