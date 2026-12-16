import { describe, expect, it, vi, beforeEach, beforeAll } from 'vitest';
import { NextResponse } from 'next/server';
import { decisionState, physicalHealthData } from '@sharpit/server/lib/plan-gate/test-fixtures';
import { consumeCoachProgressStream } from '@sharpit/app/lib/coach/chat/transcript/coach-progress-stream';
import type { AdaptPayload } from './handler';
import { prePushRoom } from '@sharpit/shared/test-timeouts';

vi.mock('@sharpit/server/lib/travel-context/service', () => ({
  listRestrictionsOverlapping: vi.fn().mockResolvedValue([]),
}));

vi.mock('@sharpit/server/lib/health/activity-status-service', () => ({
  getActivityStatusStoreDb: vi
    .fn()
    .mockResolvedValue({ status: 'active', retention: { kind: 'until_modified' } }),
}));

vi.mock('@sharpit/server/lib/strength/exercise-history', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  loadStrengthHistoryBlock: vi.fn(async () => ''),
  loadStrengthBestKg: vi.fn(async () => ({})),
}));

vi.mock('@sharpit/server/lib/ai', () => ({
  COACH_MODEL: 'mock-model',
  COACH_STRUCTURED_MODEL: 'mock-structured-model',
  COACH_REASONING_LEVEL: { structured: 'medium', plan: 'low' },
  coachGatewayOptions: {},
  isCoachConfigured: () => true,
}));

vi.mock('@sharpit/server/lib/auth/current-athlete', () => ({
  getCurrentAthleteId: vi.fn().mockResolvedValue('default'),
}));

vi.mock('@sharpit/server/lib/rate-limit', () => ({
  checkRateLimit: vi.fn().mockResolvedValue({ ok: true }),
  rateLimitJsonResponse: vi.fn((result) => ({
    body: { error: 'limited', retryAfterSeconds: result.retryAfterSeconds },
    status: result.cause === 'unavailable' ? 503 : 429,
  })),
  rateLimiters: { coachAdapt: {} },
}));

vi.mock('@sharpit/server/lib/coach/stream-structured-generation', () => ({
  runStructuredCoachStream: vi.fn(),
}));

vi.mock('@sharpit/server/lib/coach/context/coach-context', () => ({
  buildCoachContext: vi.fn().mockResolvedValue({ trainingZones: [] }),
  formatCoachContext: () => 'mock coach context',
}));

vi.mock('@sharpit/server/lib/queries/health-grounds', () => ({
  getHealthGrounds: vi.fn().mockResolvedValue([]),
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
  getGoals: vi.fn().mockResolvedValue([]),
  getActivitiesList: vi.fn().mockResolvedValue([]),
  getPlannedSessions: vi.fn().mockResolvedValue([]),
  getPlannedSessionsForCoach: vi.fn().mockResolvedValue([]),
  getActiveTrainingPlan: vi.fn().mockResolvedValue(null),
  getAthleteProfile: vi.fn().mockResolvedValue(null),
  getTrainingZoneNotes: vi.fn().mockResolvedValue([]),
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

describe('POST /api/coach/adapt', () => {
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

  /** The route short-circuits when nothing is planned, so gate tests need a session. */
  async function givenUpcomingSession() {
    const { getPlannedSessionsForCoach } = await import('@sharpit/server/lib/queries');
    vi.mocked(getPlannedSessionsForCoach).mockResolvedValue([
      {
        id: 'existing-1',
        date: new Date('2026-07-20T00:00:00Z'),
        type: 'RUN',
        intensity: 'ENDURANCE',
        durationMin: 45,
        load: 40,
        title: 'Footing',
        completed: false,
        brickGroupId: null,
      },
    ] as never);
  }

  it('answers without calling the model when nothing is planned in the window', async () => {
    const { runStructuredCoachStream } =
      await import('@sharpit/server/lib/coach/stream-structured-generation');
    const { getPlannedSessionsForCoach } = await import('@sharpit/server/lib/queries');
    vi.mocked(getPlannedSessionsForCoach).mockResolvedValue([] as never);

    const { POST } = await importRoute();
    const response = await POST(
      new Request('http://localhost/api/coach/adapt', { method: 'POST', body: JSON.stringify({}) }),
    );
    const body = await consumeCoachProgressStream<AdaptPayload, unknown>(response);

    expect(body.changes).toHaveLength(0);
    expect(body.summary).toMatch(/rien à réadapter/i);
    // The whole point: no generation is paid for when there is nothing to adapt.
    expect(runStructuredCoachStream).not.toHaveBeenCalled();
  });

  it('carries the near-limit warning header when the budget check flags one', async () => {
    const { ensureFreeAiBudget } = await import('@sharpit/server/lib/access/ai-budget');
    const { getPlannedSessionsForCoach } = await import('@sharpit/server/lib/queries');
    vi.mocked(getPlannedSessionsForCoach).mockResolvedValue([] as never);
    vi.mocked(ensureFreeAiBudget).mockResolvedValueOnce({
      allowed: true,
      isPro: false,
      warning: true,
      retryAfterSeconds: null,
    });

    const { POST } = await importRoute();
    const response = await POST(
      new Request('http://localhost/api/coach/adapt', { method: 'POST', body: JSON.stringify({}) }),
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
      new Request('http://localhost/api/coach/adapt', { method: 'POST', body: JSON.stringify({}) }),
    );
    const body = await response.json();

    expect(response.status).toBe(402);
    expect(response.headers.get('Retry-After')).toBe('5400');
    expect(body.retryAfterSeconds).toBe(5_400);
  });

  it('tells the coach which upcoming sessions are key, and to protect them', async () => {
    const { runStructuredCoachStream } =
      await import('@sharpit/server/lib/coach/stream-structured-generation');
    const { getPlannedSessionsForCoach } = await import('@sharpit/server/lib/queries');
    vi.mocked(getPlannedSessionsForCoach).mockResolvedValue([
      {
        id: 'key-1',
        date: new Date('2026-07-21T00:00:00Z'),
        type: 'RUN',
        intensity: 'THRESHOLD',
        durationMin: 50,
        load: 70,
        title: 'Seuil',
        completed: false,
        isKey: true,
        brickGroupId: null,
      },
    ] as never);
    vi.mocked(runStructuredCoachStream).mockResolvedValue({
      output: { summary: 'Rien à changer', changes: [] },
      usage: { inputTokens: 10, outputTokens: 10, totalTokens: 20 },
    } as never);

    const { POST } = await importRoute();
    await consumeCoachProgressStream<AdaptPayload, unknown>(
      await POST(
        new Request('http://localhost/api/coach/adapt', {
          method: 'POST',
          body: JSON.stringify({}),
        }),
      ),
    );

    const call = vi.mocked(runStructuredCoachStream).mock.calls.at(-1)?.[0];
    expect(call?.prompt).toContain('id=key-1');
    expect(call?.prompt).toMatch(/id=key-1 .*\[clé\]/);
    expect(call?.system).toContain("sacrifie d'abord les séances non clés");
  });

  it('asks its questions first, with no changes, when an answer it lacks decides them', async () => {
    const { runStructuredCoachStream } =
      await import('@sharpit/server/lib/coach/stream-structured-generation');
    await givenUpcomingSession();
    const questions = [
      { question: 'Combien de temps as-tu cette semaine ?', choices: ['Moins de 4 h', '4 à 6 h'] },
    ];
    vi.mocked(runStructuredCoachStream).mockResolvedValue({
      output: {
        summary: 'Avant de réorganiser, il me faut ton temps disponible.',
        questions,
        changes: [],
      },
      usage: { inputTokens: 10, outputTokens: 10, totalTokens: 20 },
    } as never);

    const { POST } = await importRoute();
    const body = await consumeCoachProgressStream<AdaptPayload, unknown>(
      await POST(
        new Request('http://localhost/api/coach/adapt', {
          method: 'POST',
          body: JSON.stringify({ focus: 'J’ai raté ma sortie longue.' }),
        }),
      ),
    );

    expect(body.questions).toEqual(questions);
    expect(body.changes).toEqual([]);
    const call = vi.mocked(runStructuredCoachStream).mock.calls.at(-1)?.[0];
    expect(call?.system).toContain('questions :');
  });

  it('proposes with the answers and never asks twice', async () => {
    const { runStructuredCoachStream } =
      await import('@sharpit/server/lib/coach/stream-structured-generation');
    await givenUpcomingSession();
    vi.mocked(runStructuredCoachStream).mockResolvedValue({
      output: {
        summary: 'Semaine allégée.',
        questions: [{ question: 'Encore une ?', choices: ['Oui', 'Non'] }],
        changes: [
          {
            action: 'REMOVE',
            sessionId: 'existing-1',
            date: null,
            type: null,
            intensity: null,
            title: null,
            description: null,
            durationMin: null,
            load: null,
            reason: 'Moins de 4 h cette semaine',
          },
        ],
      },
      usage: { inputTokens: 10, outputTokens: 10, totalTokens: 20 },
    } as never);

    const { POST } = await importRoute();
    const body = await consumeCoachProgressStream<AdaptPayload, unknown>(
      await POST(
        new Request('http://localhost/api/coach/adapt', {
          method: 'POST',
          body: JSON.stringify({
            focus: 'J’ai raté ma sortie longue.',
            answers: [
              { question: 'Combien de temps as-tu cette semaine ?', answer: 'Moins de 4 h' },
            ],
          }),
        }),
      ),
    );

    expect(body.questions).toBeUndefined();
    expect(body.changes).toHaveLength(1);
    const call = vi.mocked(runStructuredCoachStream).mock.calls.at(-1)?.[0];
    expect(call?.prompt).toMatch(/Combien de temps as-tu cette semaine \?\S* → \S*Moins de 4 h/);
    expect(call?.prompt).toContain('ne repose aucune question');
  });

  it('refuses more than two answers', async () => {
    const { POST } = await importRoute();
    const answer = { question: 'Q ?', answer: 'R' };
    const response = await POST(
      new Request('http://localhost/api/coach/adapt', {
        method: 'POST',
        body: JSON.stringify({ answers: [answer, answer, answer] }),
      }),
    );
    expect(response.status).toBe(400);
  });

  it('does not gate REMOVE changes — they pass through with no gate entry', async () => {
    const { runStructuredCoachStream } =
      await import('@sharpit/server/lib/coach/stream-structured-generation');
    const { getOrBuildAthleteSnapshot } =
      await import('@sharpit/server/lib/athlete-state/snapshot-service');
    await givenUpcomingSession();

    vi.mocked(runStructuredCoachStream).mockResolvedValue({
      output: {
        summary: 'Suppression d’une séance en trop',
        changes: [
          {
            action: 'REMOVE',
            sessionId: 'existing-1',
            date: null,
            type: null,
            intensity: null,
            title: null,
            description: null,
            durationMin: null,
            load: null,
            reason: 'Fatigue élevée cette semaine',
          },
        ],
      },
      usage: { inputTokens: 10, outputTokens: 10, totalTokens: 20 },
    } as never);

    vi.mocked(getOrBuildAthleteSnapshot).mockResolvedValue({
      decision: decisionState(),
      physicalHealth: physicalHealthData(),
      fatigue: { trainingCapacity: 'FULL' },
    } as never);

    const { POST } = await importRoute();
    const response = await POST(
      new Request('http://localhost/api/coach/adapt', { method: 'POST', body: JSON.stringify({}) }),
    );
    const body = await consumeCoachProgressStream<AdaptPayload, unknown>(response);

    expect(response.status).toBe(200);
    expect(body.changes).toHaveLength(1);
    expect(body.changes[0].action).toBe('REMOVE');
    expect(body.gate.sessions).toHaveLength(0);
    // getOrBuildAthleteSnapshot never called — no ADD/MODIFY proposals to gate.
    expect(getOrBuildAthleteSnapshot).not.toHaveBeenCalled();
  });

  it('offers an ADD change the Gate rejects as its lighter version when a pain limits capacity', async () => {
    const { runStructuredCoachStream } =
      await import('@sharpit/server/lib/coach/stream-structured-generation');
    const { getOrBuildAthleteSnapshot } =
      await import('@sharpit/server/lib/athlete-state/snapshot-service');
    await givenUpcomingSession();

    vi.mocked(runStructuredCoachStream).mockResolvedValue({
      output: {
        summary: 'Ajout d’une séance de seuil',
        changes: [
          {
            action: 'ADD',
            sessionId: null,
            // A day still to come: a past date is rejected whatever the intensity.
            date: new Date(Date.now() + 2 * 86_400_000).toISOString().slice(0, 10),
            type: 'BIKE',
            intensity: 'THRESHOLD',
            title: 'Seuil vélo',
            description: null,
            durationMin: 60,
            load: 75,
            reason: 'Combler le trou de la semaine',
          },
        ],
      },
      usage: { inputTokens: 10, outputTokens: 10, totalTokens: 20 },
    } as never);

    vi.mocked(getOrBuildAthleteSnapshot).mockResolvedValue({
      snapshotId: 'snap-adapt-1',
      confidence: 0.8,
      decision: decisionState(),
      // The change is for a later day: only what holds for the whole week can reject it.
      physicalHealth: physicalHealthData({ aggregateTrainingCapacity: 'LIMITED' }),
      fatigue: { trainingCapacity: 'FULL' },
      todaysDecision: 'TRAIN_SMART',
    } as never);

    const { POST } = await importRoute();
    const response = await POST(
      new Request('http://localhost/api/coach/adapt', { method: 'POST', body: JSON.stringify({}) }),
    );
    const body = await consumeCoachProgressStream<AdaptPayload, unknown>(response);

    expect(response.status).toBe(200);
    // The threshold ride comes back in endurance, with the Gate's reason instead of the coach's.
    expect(body.changes).toHaveLength(1);
    expect(body.changes[0]).toMatchObject({
      action: 'ADD',
      type: 'BIKE',
      intensity: 'ENDURANCE',
      load: 45,
      title: 'Vélo · Endurance',
    });
    expect(body.changes[0].reason).toContain('Capacité limitée par une condition physique active');
    expect(body.gate.sessions).toHaveLength(1);
    expect(body.gate.sessions[0].status).not.toBe('REJECTED');
    // The rejected change is remembered, and its lighter version is a decision of its own.
    const { createCoachingDecision } =
      await import('@sharpit/server/lib/decision-memory/repository');
    const recorded = vi
      .mocked(createCoachingDecision)
      .mock.calls.map(([, decision]) => decision.gateResult.status);
    expect(recorded).toHaveLength(2);
    expect(recorded.filter((status) => status === 'REJECTED')).toHaveLength(1);
  });

  it('resolves a MODIFY proposal by merging the change onto the existing session for date-dependent rules', async () => {
    const { runStructuredCoachStream } =
      await import('@sharpit/server/lib/coach/stream-structured-generation');
    const { getOrBuildAthleteSnapshot } =
      await import('@sharpit/server/lib/athlete-state/snapshot-service');
    const { getPlannedSessionsForCoach } = await import('@sharpit/server/lib/queries');

    vi.mocked(getPlannedSessionsForCoach).mockResolvedValue([
      {
        id: 'existing-1',
        date: new Date('2026-07-10T00:00:00Z'),
        type: 'RUN',
        intensity: 'ENDURANCE',
        durationMin: 45,
        load: 40,
        title: 'Footing',
        completed: false,
        brickGroupId: null,
      },
    ] as never);

    vi.mocked(runStructuredCoachStream).mockResolvedValue({
      output: {
        summary: 'Allègement de la charge',
        changes: [
          {
            action: 'MODIFY',
            sessionId: 'existing-1',
            date: null,
            type: null,
            intensity: null,
            title: null,
            description: null,
            durationMin: null,
            load: 15,
            reason: 'Fatigue accrue après la dernière séance',
          },
        ],
      },
      usage: { inputTokens: 10, outputTokens: 10, totalTokens: 20 },
    } as never);

    vi.mocked(getOrBuildAthleteSnapshot).mockResolvedValue({
      snapshotId: 'snap-adapt-2',
      confidence: 0.8,
      decision: decisionState(),
      physicalHealth: physicalHealthData(),
      fatigue: { trainingCapacity: 'FULL' },
      todaysDecision: 'TRAIN_SMART',
    } as never);

    const { POST } = await importRoute();
    const response = await POST(
      new Request('http://localhost/api/coach/adapt', { method: 'POST', body: JSON.stringify({}) }),
    );
    const body = await consumeCoachProgressStream<AdaptPayload, unknown>(response);

    expect(response.status).toBe(200);
    expect(body.gate.sessions).toHaveLength(1);
    // The past date on the existing session (2026-07-10) must not trigger PAST_DATE —
    // MODIFY only changes load; the rule must resolve the *effective* date correctly
    // without treating the existing session's own date as a new proposal in the past.
    expect(body.gate.sessions[0].proposal.date).toBe('2026-07-10');
  });

  it('carries an authored endurance structure onto the gated proposal', async () => {
    // Ahead of now: a change dated in the past is rejected, and a rejected change is not shown.
    const inThreeDays = new Date(Date.now() + 3 * 86_400_000).toISOString().slice(0, 10);
    const { runStructuredCoachStream } =
      await import('@sharpit/server/lib/coach/stream-structured-generation');
    const { getOrBuildAthleteSnapshot } =
      await import('@sharpit/server/lib/athlete-state/snapshot-service');
    const { createCoachingDecision } =
      await import('@sharpit/server/lib/decision-memory/repository');
    await givenUpcomingSession();

    vi.mocked(runStructuredCoachStream).mockResolvedValue({
      output: {
        summary: 'Structurer la séance de seuil',
        changes: [
          {
            action: 'ADD',
            sessionId: null,
            date: inThreeDays,
            type: 'RUN',
            intensity: 'THRESHOLD',
            title: '5×5 min seuil',
            description: null,
            durationMin: 60,
            load: 70,
            reason: 'Bloc qualité de la semaine',
            endurancePrescription: {
              blocks: [
                { steps: [{ kind: 'warmup', minutes: 15 }] },
                {
                  times: 5,
                  steps: [
                    { kind: 'interval', minutes: 5, effort: 'THRESHOLD' },
                    { kind: 'recovery', minutes: 2 },
                  ],
                },
              ],
            },
          },
        ],
      },
      usage: { inputTokens: 10, outputTokens: 10, totalTokens: 20 },
    } as never);

    vi.mocked(getOrBuildAthleteSnapshot).mockResolvedValue({
      snapshotId: 'snap-adapt-2',
      confidence: 0.8,
      decision: decisionState(),
      physicalHealth: physicalHealthData(),
      fatigue: { trainingCapacity: 'FULL' },
      todaysDecision: 'TRAIN_SMART',
    } as never);

    const { POST } = await importRoute();
    const body = await consumeCoachProgressStream<AdaptPayload, unknown>(
      await POST(
        new Request('http://localhost/api/coach/adapt', {
          method: 'POST',
          body: JSON.stringify({}),
        }),
      ),
    );

    expect(body.changes[0].endurancePrescription?.blocks).toHaveLength(2);
    const [[, call]] = vi.mocked(createCoachingDecision).mock.calls;
    expect(call.proposal.endurancePrescription?.blocks?.[1]?.times).toBe(5);
  });

  it('persists a CoachingDecision even for a REJECTED proposal, preserving the exact gate result', async () => {
    const { runStructuredCoachStream } =
      await import('@sharpit/server/lib/coach/stream-structured-generation');
    const { getOrBuildAthleteSnapshot } =
      await import('@sharpit/server/lib/athlete-state/snapshot-service');
    const { createCoachingDecision } =
      await import('@sharpit/server/lib/decision-memory/repository');

    vi.mocked(runStructuredCoachStream).mockResolvedValue({
      output: {
        summary: 'Ajout',
        changes: [
          {
            action: 'ADD',
            sessionId: null,
            date: '2026-07-20',
            type: 'RUN',
            intensity: 'VO2MAX',
            title: 'VO2max',
            description: null,
            durationMin: 40,
            load: 65,
            reason: 'Test',
          },
        ],
      },
      usage: { inputTokens: 10, outputTokens: 10, totalTokens: 20 },
    } as never);

    vi.mocked(getOrBuildAthleteSnapshot).mockResolvedValue({
      snapshotId: 'snap-adapt-3',
      confidence: 0.9,
      decision: decisionState({ overallVerdict: 'CAUTION' }),
      physicalHealth: physicalHealthData(),
      fatigue: { trainingCapacity: 'FULL' },
      todaysDecision: 'CAUTION',
    } as never);

    const { POST } = await importRoute();
    // The route answers with a stream: the Gate and the decision writes only run
    // once it is drained, so consume it before asserting on the side effects.
    await consumeCoachProgressStream(
      await POST(
        new Request('http://localhost/api/coach/adapt', {
          method: 'POST',
          body: JSON.stringify({}),
        }),
      ),
    );

    expect(createCoachingDecision).toHaveBeenCalledTimes(1);
    const [[, call]] = vi.mocked(createCoachingDecision).mock.calls;
    expect(call.source).toBe('PLAN_ADAPTER');
    expect(call.gateResult.status).toBe('REJECTED');
    expect(call.snapshotIdAtRecommendation).toBe('snap-adapt-3');
  });
});

describe('POST /api/coach/adapt · Pro (ADR-097)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('refuses a Free athlete before the coach', async () => {
    const { requirePro } = await import('@sharpit/server/lib/access/require-pro');
    const { runStructuredCoachStream } =
      await import('@sharpit/server/lib/coach/stream-structured-generation');
    vi.mocked(requirePro).mockResolvedValueOnce(
      NextResponse.json({ error: 'pro_required' }, { status: 403 }),
    );

    const { POST } = await importRoute();
    const response = await POST(
      new Request('http://localhost/api/coach/adapt', { method: 'POST', body: JSON.stringify({}) }),
    );

    expect(response.status).toBe(403);
    expect(requirePro).toHaveBeenCalledWith(expect.any(String));
    expect(runStructuredCoachStream).not.toHaveBeenCalled();
  });
});

describe('adaptQuestionsToAsk', () => {
  it('asks only before any answer, and never an ambiguous card', async () => {
    const { adaptQuestionsToAsk } = await importRoute();
    const one = { question: 'Combien de temps ?', choices: ['Peu', 'Beaucoup'] };
    expect(adaptQuestionsToAsk([one], false)).toEqual([one]);
    expect(adaptQuestionsToAsk([one], true)).toBeNull();
    expect(adaptQuestionsToAsk(null, false)).toBeNull();
    expect(adaptQuestionsToAsk([{ ...one, choices: ['Peu', 'peu'] }], false)).toBeNull();
  });
});
