import { beforeEach, describe, expect, it, vi } from 'vitest';
import { analyzeBrick, analyzePlannedSession } from './coach-analysis';

// Hoisted so the mock factories can reach them when the static import below loads the module.
const { generateText, queries, hasAiConsent, isPro } = vi.hoisted(() => ({
  generateText: vi.fn(),
  hasAiConsent: vi.fn(),
  isPro: vi.fn(),
  queries: {
    getActivePhysicalNotes: vi.fn(),
    getAthleteProfile: vi.fn(),
    getBrickEvaluation: vi.fn(),
    getBrickSessions: vi.fn(),
    getPlannedSessionById: vi.fn(),
  },
}));

vi.mock('@sharpit/server/lib/ai', () => ({
  COACH_MODEL: 'mock-model',
  coachAnalysisGatewayOptions: {},
  isCoachConfigured: () => true,
}));
vi.mock('@sharpit/server/lib/access/is-pro-athlete', () => ({ isProAthlete: isPro }));
vi.mock('ai', () => ({ generateText, Output: { object: (config: unknown) => config } }));
vi.mock('@sharpit/server/lib/queries', () => queries);
vi.mock('@sharpit/server/lib/privacy/consent-store', () => ({
  athleteHasAiProcessingConsent: hasAiConsent,
}));
vi.mock('@sharpit/db/client', () => ({ prisma: { activityStream: { findUnique: vi.fn() } } }));

beforeEach(() => {
  vi.clearAllMocks();
  hasAiConsent.mockResolvedValue(true);
  isPro.mockResolvedValue(true);
});

describe('session analysis and Strava-only activities (ADR-126)', () => {
  it('computes the reading of a Strava-only session without calling a model (ADR-173)', async () => {
    queries.getPlannedSessionById.mockResolvedValue({
      id: 'p1',
      durationMin: 60,
      intensity: 'ENDURANCE',
      description: null,
      activity: {
        id: 'a1',
        source: 'strava',
        notes: 'never sent anywhere',
        type: 'BIKE',
        duration: 3600,
        bikeMetrics: { normalizedPower: 170, avgPower: 160 },
      },
    });
    queries.getAthleteProfile.mockResolvedValue({ ftpW: 250 });

    const analysis = await analyzePlannedSession('athlete-1', 'p1');

    expect(analysis).toMatchObject({ complianceScore: 100, verdict: 'AS_PLANNED' });
    expect(generateText).not.toHaveBeenCalled();
  });

  it('does not analyse a brick with a Strava-only leg', async () => {
    queries.getBrickSessions.mockResolvedValue([
      { id: 'p1', type: 'BIKE', activity: { id: 'a1', source: 'garmin' } },
      { id: 'p2', type: 'RUN', activity: { id: 'a2', source: 'strava' } },
    ]);

    expect(await analyzeBrick('athlete-1', 'brick-1')).toBeNull();
    expect(generateText).not.toHaveBeenCalled();
  });

  it('computes the reading instead of calling a model without the AI consent', async () => {
    hasAiConsent.mockResolvedValue(false);
    queries.getPlannedSessionById.mockResolvedValue({
      id: 'p1',
      durationMin: 60,
      intensity: 'ENDURANCE',
      description: null,
      activity: { id: 'a1', source: 'garmin', notes: 'private', type: 'RUN', duration: 3600 },
    });
    queries.getAthleteProfile.mockResolvedValue({});

    const analysis = await analyzePlannedSession('athlete-1', 'p1');

    expect(analysis).toMatchObject({ verdict: 'AS_PLANNED' });
    expect(generateText).not.toHaveBeenCalled();
  });

  it('does not analyse a brick without the AI consent', async () => {
    hasAiConsent.mockResolvedValue(false);
    queries.getBrickSessions.mockResolvedValue([
      { id: 'p1', type: 'BIKE', activity: { id: 'a1', source: 'garmin' } },
      { id: 'p2', type: 'RUN', activity: { id: 'a2', source: 'garmin' } },
    ]);

    expect(await analyzeBrick('athlete-1', 'brick-1')).toBeNull();
    expect(generateText).not.toHaveBeenCalled();
  });

  it('computes the reading of a Free athlete instead of calling a model (ADR-196)', async () => {
    isPro.mockResolvedValue(false);
    queries.getPlannedSessionById.mockResolvedValue({
      id: 'p1',
      durationMin: 60,
      intensity: 'ENDURANCE',
      description: null,
      activity: { id: 'a1', source: 'garmin', notes: 'private', type: 'RUN', duration: 3000 },
    });
    queries.getAthleteProfile.mockResolvedValue({});

    const analysis = await analyzePlannedSession('athlete-1', 'p1');

    expect(analysis).toMatchObject({ verdict: 'SHORTER' });
    expect(analysis?.remarks.at(-1)).toBe('Note calculée sur tes chiffres, sans lecture du coach.');
    expect(generateText).not.toHaveBeenCalled();
  });

  it('reads a strength session on its sets, never its minutes, without a model (ADR-196)', async () => {
    isPro.mockResolvedValue(false);
    const squat = { exercise: 'Squat', sets: 3, reps: 8, weightKg: 60 };
    queries.getPlannedSessionById.mockResolvedValue({
      id: 'p1',
      type: 'STRENGTH',
      durationMin: 60,
      intensity: null,
      description: null,
      strengthPrescription: { version: 1, sets: [{ ...squat, order: 0 }] },
      activity: {
        id: 'a1',
        source: 'garmin',
        type: 'STRENGTH',
        duration: 1200,
        strengthSets: [squat],
      },
    });

    const analysis = await analyzePlannedSession('athlete-1', 'p1');

    expect(analysis?.verdict).not.toBe('SHORTER');
    expect(analysis?.remarks[0]).toBe('Exercices faits : 1 sur 1 prévus.');
    expect(generateText).not.toHaveBeenCalled();
  });
});
