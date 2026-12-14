import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));

const ME = 'athlete_me';

/** A data layer that holds two athletes: any read for the other one would show up in the answer. */
const db = vi.hoisted(() => ({
  activities: [] as Array<Record<string, unknown>>,
}));

function activity(id: string, athleteId: string, source = 'garmin') {
  return {
    id,
    athleteId,
    source,
    type: 'RUN',
    date: new Date('2026-11-30T07:00:00Z'),
    title: `run of ${athleteId}`,
    duration: 3600,
    load: 55,
    rpe: 5,
    feeling: null,
    notes: null,
    mergedIntoId: null,
    multisportLegs: null,
    runMetrics: {
      distanceM: 10_000,
      paceSecPerKm: 360,
      avgHr: 150,
      avgPower: null,
      cadence: 170,
      elevationM: 40,
    },
    bikeMetrics: null,
    swimMetrics: null,
    hikeMetrics: null,
    strengthSets: [],
    plannedSession: null,
    goal: null,
  };
}

vi.mock('@sharpit/server/lib/queries', () => ({
  getActivitiesList: vi.fn(async (athleteId: string, params: { forAi?: boolean; limit?: number }) =>
    db.activities
      .filter((row) => row.athleteId === athleteId)
      .filter((row) => !params.forAi || row.source !== 'strava')
      .slice(0, params.limit),
  ),
  getActivityById: vi.fn(
    async (athleteId: string, id: string) =>
      db.activities.find((row) => row.id === id && row.athleteId === athleteId) ?? null,
  ),
  getAthleteProfile: vi.fn(async (athleteId: string) => ({ id: athleteId, ftpW: 250, lthr: 165 })),
  getGoals: vi.fn(async () => []),
  getHealthEntries: vi.fn(async () => []),
  getPlannedSessions: vi.fn(async () => []),
  getTrainingZoneNotes: vi.fn(async () => []),
}));
vi.mock('@sharpit/server/lib/journal/wellness-checkin', () => ({
  todayTrainingDayIdForAthlete: vi.fn(async () => '2026-12-01'),
}));
vi.mock('@sharpit/server/infrastructure/athlete-state/snapshot-repository', () => ({
  getLatestAthleteSnapshot: vi.fn(async () => null),
}));
vi.mock('@sharpit/server/lib/presentation/v1/day-scores', () => ({ loadV1DayScores: vi.fn() }));
vi.mock('@sharpit/server/lib/training/pmc/pmc-server', () => ({
  loadAthletePmcPoints: vi.fn(async () => []),
  loadDailyTrainingStressEntries: vi.fn(async () => []),
}));
vi.mock('@sharpit/server/lib/health/health-v1-data', () => ({
  loadHealthOverviewInputs: vi.fn(async () => ({
    daily: [],
    composition: [],
    profile: null,
    biologicalAge: null,
    biologicalAgeAccess: 'pro_required',
  })),
}));

vi.mock('@sharpit/server/lib/health/health-v1', () => ({
  projectV1HealthOverview: vi.fn(() => ({
    synthesis: { biologicalAge: { years: 23, missingBloodMarkers: ['albumin', 'crp'] } },
  })),
}));

const { ATHLETE_DATA_TOOLS } = await import('./athlete-data-tools');
const pmc = await import('@sharpit/server/lib/training/pmc/pmc-server');
const queries = await import('@sharpit/server/lib/queries');
const healthData = await import('@sharpit/server/lib/health/health-v1-data');

function tool(name: string) {
  const found = ATHLETE_DATA_TOOLS.find((candidate) => candidate.name === name);
  if (!found) {
    throw new Error(`no tool ${name}`);
  }
  return found;
}

beforeEach(() => {
  vi.clearAllMocks();
  db.activities = [
    activity('a_mine', ME),
    activity('a_strava', ME, 'strava'),
    activity('a_other', 'athlete_other'),
  ];
});

describe('athlete data tools (ADR-167)', () => {
  it('exposes the seven read-only tools', () => {
    expect(ATHLETE_DATA_TOOLS.map((candidate) => candidate.name)).toEqual([
      'get_athlete_profile',
      'list_activities',
      'get_activity',
      'get_training_plan',
      'get_day_readiness',
      'get_training_load',
      'get_health_overview',
    ]);
  });

  describe('input validation', () => {
    it.each([
      ['list_activities', { limit: 51 }],
      ['list_activities', { from: '01/12/2026' }],
      ['list_activities', { sport: 'CHESS' }],
      ['list_activities', { from: '2026-12-10', to: '2026-12-01' }],
      ['get_activity', { id: '' }],
      ['get_training_plan', { from: '2026-12-01', to: '2027-01-30' }],
      ['get_training_plan', { from: '2026-12-10', to: '2026-12-01' }],
      ['get_day_readiness', { date: 'today' }],
      ['get_training_load', { days: 181 }],
    ])('%s refuses %j', async (name, input) => {
      await expect(tool(name).run(ME, input)).rejects.toThrow();
      expect(queries.getActivitiesList).not.toHaveBeenCalled();
    });

    it('gives the steps around the work a guide and the work its target (ADR-191)', async () => {
      vi.mocked(queries.getPlannedSessions).mockResolvedValueOnce([
        {
          date: new Date('2026-12-14T00:00:00.000Z'),
          startTime: '12:15',
          type: 'BIKE',
          title: 'Vélo · Tempo',
          description: null,
          durationMin: 75,
          load: 50,
          intensity: 'TEMPO',
          isKey: false,
          completed: false,
          endurancePrescription: {
            version: 1,
            sport: 'BIKE',
            blocks: [
              {
                kind: 'step',
                step: {
                  kind: 'warmup',
                  duration: { type: 'time', seconds: 900 },
                  target: { metric: 'none' },
                },
              },
              {
                kind: 'step',
                step: {
                  kind: 'interval',
                  duration: { type: 'time', seconds: 3000 },
                  target: { metric: 'power', pctMin: 80.5, pctMax: 85.5 },
                },
              },
              {
                kind: 'step',
                step: {
                  kind: 'cooldown',
                  duration: { type: 'time', seconds: 600 },
                  target: { metric: 'none' },
                },
              },
            ],
          },
        },
      ] as never);

      const plan = (await tool('get_training_plan').run(ME, {
        from: '2026-12-14',
        to: '2026-12-14',
      })) as { sessions: Array<{ steps: Array<{ target: string | null; guide: unknown }> }> };
      const [warmup, work, cooldown] = plan.sessions[0]!.steps;

      expect(warmup).toMatchObject({
        target: null,
        guide: { ceiling: 'max 181 W', feel: 'RPE 2–4 · monte progressivement' },
      });
      expect(work).toMatchObject({ target: '201–214 W', guide: null });
      expect(cooldown?.guide).toMatchObject({ ceiling: 'max 144 W' });
    });

    it('accepts a 42-day plan window', async () => {
      await expect(
        tool('get_training_plan').run(ME, { from: '2026-12-01', to: '2027-01-11' }),
      ).resolves.toMatchObject({ from: '2026-12-01', to: '2027-01-11', sessions: [] });
    });
  });

  describe('athlete scoping', () => {
    it("lists only the athlete's own activities, Strava-only ones left out (ADR-126)", async () => {
      const result = (await tool('list_activities').run(ME, {})) as {
        activities: Array<{ id: string }>;
      };
      expect(result.activities.map((row) => row.id)).toEqual(['a_mine']);
      expect(queries.getActivitiesList).toHaveBeenCalledWith(
        ME,
        expect.objectContaining({ forAi: true, limit: 20 }),
      );
    });

    it("never returns another athlete's activity, nor a Strava-only one", async () => {
      await expect(tool('get_activity').run(ME, { id: 'a_other' })).resolves.toEqual({
        found: false,
      });
      await expect(tool('get_activity').run(ME, { id: 'a_strava' })).resolves.toEqual({
        found: false,
      });
      await expect(tool('get_activity').run(ME, { id: 'a_mine' })).resolves.toMatchObject({
        found: true,
        id: 'a_mine',
        durationMin: 60,
        distanceKm: 10,
      });
    });

    it('reads every source with the athlete id it was given', async () => {
      for (const candidate of ATHLETE_DATA_TOOLS) {
        await candidate.run(ME, candidate.name === 'get_activity' ? { id: 'a_mine' } : {});
      }
      const calls = Object.values(queries)
        .filter((fn) => vi.isMockFunction(fn))
        .flatMap((fn) => (fn as ReturnType<typeof vi.fn>).mock.calls);
      expect(calls.length).toBeGreaterThan(5);
      for (const call of calls) {
        expect(call[0]).toBe(ME);
      }
    });
  });

  it('reads the health overview without the blood test (ADR-128)', async () => {
    const overview = (await tool('get_health_overview').run(ME, {})) as {
      synthesis: { biologicalAge: Record<string, unknown> };
    };
    expect(healthData.loadHealthOverviewInputs).toHaveBeenCalledWith(ME, expect.any(Date), {
      blood: false,
    });
    // Unread blood is not « missing »: the assistant would ask for a test the athlete has.
    expect(JSON.parse(JSON.stringify(overview)).synthesis.biologicalAge).toEqual({ years: 23 });
  });

  it('gives fitness, fatigue and form, never a TSS sum that carries Strava-only sessions (ADR-126)', async () => {
    vi.mocked(pmc.loadAthletePmcPoints).mockResolvedValueOnce([
      { date: '2026-12-01', tss: 80, ctl: 40.04, atl: 55.5, tsb: -15.46 },
    ] as never);
    const load = (await tool('get_training_load').run(ME, {})) as Record<string, unknown>;
    expect(load.days).toEqual([{ date: '2026-12-01', ctl: 40, atl: 55.5, tsb: -15.5 }]);
    expect(load).not.toHaveProperty('weeklyTss');
  });
});

describe('blood tests stay sealed from the MCP connector (ADR-128)', () => {
  const root = path.resolve(__dirname, '../../../../..');
  const mcpFiles = [
    'packages/server/src/lib/mcp',
    'apps/api/src/lib/mcp',
    'apps/api/src/app/mcp',
    'apps/api/src/app/.well-known',
  ].flatMap((dir) =>
    readdirSync(path.join(root, dir), { recursive: true, encoding: 'utf8' })
      .filter((file) => file.endsWith('.ts') && !file.endsWith('.test.ts'))
      .map((file) => path.join(dir, file)),
  );

  it('no MCP module reaches a blood test reader', () => {
    expect(mcpFiles.length).toBeGreaterThanOrEqual(5);
    for (const file of mcpFiles) {
      expect(readFileSync(path.join(root, file), 'utf8'), file).not.toMatch(
        /queries\/blood-tests|blood-markers|listBloodTests|getBloodTest|openBloodTest|findLatestBloodTestSince|prisma\.bloodTest/,
      );
    }
  });

  it('no MCP module is on the blood boundary allow-list', () => {
    const boundary = readFileSync(
      path.join(root, 'packages/server/src/lib/queries/blood-tests.boundary.test.ts'),
      'utf8',
    );
    expect(boundary).not.toMatch(/\bmcp\b/);
  });
});
