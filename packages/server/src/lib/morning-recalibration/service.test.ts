import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));
vi.mock('@sharpit/db/client', () => ({
  prisma: {
    plannedSession: { findMany: vi.fn(), findFirst: vi.fn(), count: vi.fn().mockResolvedValue(1) },
    activity: { findMany: vi.fn().mockResolvedValue([]) },
  },
}));
vi.mock('@sharpit/server/lib/decision-memory/repository', () => ({
  createCoachingDecision: vi.fn().mockResolvedValue({ id: 'decision-new' }),
  expireDecision: vi.fn().mockResolvedValue(undefined),
  findCoachingDecisionById: vi.fn(),
  findMorningRecalibrationDecision: vi.fn(),
  recordDecisionAction: vi.fn(),
}));
vi.mock('@sharpit/server/lib/decision-memory/build-snapshot-context', () => ({
  buildDecisionSnapshotContext: vi.fn().mockReturnValue({}),
}));
vi.mock('@sharpit/server/lib/athlete-state/snapshot-service', () => ({
  getOrBuildAthleteSnapshot: vi.fn(),
}));
vi.mock('@sharpit/server/lib/journal/wellness-checkin', () => ({
  hasMorningWellnessCheckin: vi.fn().mockResolvedValue(false),
}));
vi.mock('@sharpit/app/lib/today/rich/morning-orientation', () => ({
  nightEvidenceReady: vi.fn().mockReturnValue(true),
}));
vi.mock('@sharpit/server/lib/queries', () => ({
  updatePlannedSession: vi.fn().mockResolvedValue({}),
  getAthleteProfile: vi.fn().mockResolvedValue(null),
  getHealthEntries: vi.fn().mockResolvedValue([]),
}));
vi.mock('@sharpit/server/lib/day-lock', () => ({
  withDayLock: (_key: string, work: () => Promise<unknown>) => work(),
}));
vi.mock('./load-off-plan', () => ({ loadOffPlan: vi.fn().mockResolvedValue(null) }));
vi.mock('@sharpit/server/lib/plan-gate/build-context', () => ({
  buildGateContext: vi.fn().mockResolvedValue({ context: {} }),
}));
vi.mock('@sharpit/server/lib/plan-gate/evaluate-plan', () => ({
  evaluatePlan: vi.fn().mockReturnValue({ sessions: [], planLevelFindings: [] }),
}));

const swim = {
  id: 'ps-swim',
  type: 'SWIM',
  intensity: 'ENDURANCE',
  durationMin: 60,
  load: 50,
  title: 'Natation endurance',
  description: null,
  completed: false,
  activityId: null,
  date: new Date('2026-10-02T00:00:00Z'),
  startTime: null,
  goalId: null,
};

const recoverNight = {
  decision: { overallVerdict: 'RECOVER', confidenceTier: 'HIGH' },
  fatigue: { trainingCapacity: 'REDUCED' },
};

async function deps() {
  const { prisma } = await import('@sharpit/db/client');
  const repo = await import('@sharpit/server/lib/decision-memory/repository');
  const snapshots = await import('@sharpit/server/lib/athlete-state/snapshot-service');
  const night = await import('@sharpit/app/lib/today/rich/morning-orientation');
  return { prisma, repo, snapshots, night };
}

describe('morning recalibration service', () => {
  beforeEach(async () => {
    vi.clearAllMocks();
    const { prisma, repo, snapshots, night } = await deps();
    vi.mocked(prisma.plannedSession.findMany).mockResolvedValue([swim] as never);
    vi.mocked(repo.findMorningRecalibrationDecision).mockResolvedValue(null);
    vi.mocked(snapshots.getOrBuildAthleteSnapshot).mockResolvedValue(recoverNight as never);
    vi.mocked(night.nightEvidenceReady).mockReturnValue(true);
  });

  it('proposes once the night is read, without waiting for the check-in', async () => {
    const { ensureMorningRecalibration } = await import('./service');

    const result = await ensureMorningRecalibration('athlete-1', '2026-10-02');

    expect(result.created).toBe(true);
    expect(result.presentation).toMatchObject({
      decisionId: 'decision-new',
      direction: 'DOWN',
      toIntensity: 'RECOVERY',
      toDurationMin: 45,
    });
  });

  it('stays silent while the night is still being read', async () => {
    const { night, repo } = await deps();
    vi.mocked(night.nightEvidenceReady).mockReturnValue(false);
    const { ensureMorningRecalibration } = await import('./service');

    const result = await ensureMorningRecalibration('athlete-1', '2026-10-02');

    expect(result.presentation).toBeNull();
    expect(repo.createCoachingDecision).not.toHaveBeenCalled();
  });

  it('replaces a proposal still waiting once the check-in arrives', async () => {
    const { repo } = await deps();
    vi.mocked(repo.findMorningRecalibrationDecision)
      .mockResolvedValueOnce({ id: 'decision-old', status: 'PRESENTED' } as never)
      .mockResolvedValueOnce({
        id: 'decision-old',
        status: 'EXPIRED',
        proposal: { sessionId: 'ps-swim' },
        snapshotContext: { morningRecalibration: {} },
      } as never);
    const { refreshMorningRecalibrationAfterCheckIn } = await import('./service');

    const result = await refreshMorningRecalibrationAfterCheckIn('athlete-1', '2026-10-02');

    expect(repo.expireDecision).toHaveBeenCalledWith('decision-old');
    expect(result.created).toBe(true);
    expect(result.presentation?.decisionId).toBe('decision-new');
  });

  it('keeps a proposal the athlete already answered', async () => {
    const { repo } = await deps();
    vi.mocked(repo.findMorningRecalibrationDecision).mockResolvedValue({
      id: 'decision-old',
      status: 'ACCEPTED',
      proposal: { sessionId: 'ps-swim', type: 'SWIM' },
      snapshotContext: {
        morningRecalibration: { direction: 'DOWN', changeSummary: 'x', why: 'y' },
      },
    } as never);
    const { prisma } = await deps();
    vi.mocked(prisma.plannedSession.findFirst).mockResolvedValue({ type: 'SWIM' } as never);
    const { refreshMorningRecalibrationAfterCheckIn } = await import('./service');

    const result = await refreshMorningRecalibrationAfterCheckIn('athlete-1', '2026-10-02');

    expect(repo.expireDecision).not.toHaveBeenCalled();
    expect(repo.createCoachingDecision).not.toHaveBeenCalled();
    expect(result.presentation?.status).toBe('ACCEPTED');
  });
});

describe('a day with several sessions, and a day to do more', () => {
  const nights = Array.from({ length: 35 }, (_, n) => ({
    date: new Date(Date.parse('2026-10-02T00:00:00Z') - n * 86_400_000),
    hrv: n < 7 ? 70 : n % 2 === 0 ? 64 : 76,
    restingHr: n % 2 === 0 ? 46 : 48,
    sleepMinutes: 450,
  }));
  const goodNight = {
    decision: { overallVerdict: 'TRAIN_HARD', confidenceTier: 'HIGH' },
    fatigue: { trainingCapacity: 'FULL', fatigueLevel: 'FRESH' },
  };
  const ride = { ...swim, id: 'ps-ride', type: 'BIKE', durationMin: 75, load: 45 };

  beforeEach(async () => {
    vi.clearAllMocks();
    const { prisma, repo, snapshots, night } = await deps();
    const queries = await import('@sharpit/server/lib/queries');
    vi.mocked(prisma.plannedSession.findMany).mockResolvedValue([ride] as never);
    vi.mocked(repo.findMorningRecalibrationDecision).mockResolvedValue(null);
    vi.mocked(snapshots.getOrBuildAthleteSnapshot).mockResolvedValue(goodNight as never);
    vi.mocked(night.nightEvidenceReady).mockReturnValue(true);
    vi.mocked(queries.getHealthEntries).mockResolvedValue(nights as never);
  });

  const ensure = async () =>
    (await import('./service')).ensureMorningRecalibration('athlete-1', '2026-10-02');

  it('eases the session that weighs the most', async () => {
    const { prisma, snapshots } = await deps();
    vi.mocked(snapshots.getOrBuildAthleteSnapshot).mockResolvedValue(recoverNight as never);
    const light = { ...swim, load: 20 };
    vi.mocked(prisma.plannedSession.findMany).mockResolvedValue([light, ride] as never);

    expect((await ensure()).presentation?.sessionId).toBe('ps-ride');
  });

  it('adds blocks and carries the figures that justify them', async () => {
    const { presentation } = await ensure();

    expect(presentation).toMatchObject({ direction: 'UP', toIntensity: 'TEMPO' });
    expect(presentation?.changes[0]).toEqual({
      label: 'Blocs',
      from: 'Aucun',
      to: '3 × 8 min tempo',
    });
    expect(presentation?.evidence[0]).toMatchObject({ key: 'HRV_TREND', status: 'GOOD' });
    expect(presentation?.shapes?.to.filter((step) => step.isWork)).toHaveLength(3);
  });

  it('adds nothing the day after hard work, nor the day before', async () => {
    const { prisma } = await deps();
    for (const other of [
      { date: new Date('2026-10-01T00:00:00Z'), completed: true },
      { date: new Date('2026-10-03T00:00:00Z') },
    ]) {
      vi.mocked(prisma.plannedSession.findMany).mockResolvedValue([
        ride,
        { ...ride, ...other, id: 'ps-hard', intensity: 'THRESHOLD' },
      ] as never);
      expect((await ensure()).presentation).toBeNull();
    }
  });

  it('adds nothing the plan’s own rules refuse', async () => {
    const { evaluatePlan } = await import('@sharpit/server/lib/plan-gate/evaluate-plan');
    vi.mocked(evaluatePlan).mockReturnValueOnce({
      sessions: [{ status: 'REJECTED' }],
      planLevelFindings: [],
    } as never);

    expect((await ensure()).presentation).toBeNull();
  });
});

describe('the day revised after an effort beside the plan (ADR-227)', () => {
  const at = (clock: string) => new Date(`2026-10-02T${clock}:00Z`);
  const match = {
    today: [{ type: 'OTHER', sport: 'soccer', minutes: 60, load: 70 }],
    yesterday: [],
    usualDay: 50,
    lastArrivedAt: at('12:00'),
  };
  const revise = async () =>
    (await import('./service')).reviseDayAfterOffPlan('athlete-1', '2026-10-02');

  beforeEach(async () => {
    vi.clearAllMocks();
    const { prisma, repo, snapshots } = await deps();
    const { loadOffPlan } = await import('./load-off-plan');
    vi.mocked(loadOffPlan).mockResolvedValue(match as never);
    vi.mocked(prisma.plannedSession.findMany).mockResolvedValue([swim] as never);
    vi.mocked(repo.findMorningRecalibrationDecision).mockResolvedValue(null);
    vi.mocked(snapshots.getOrBuildAthleteSnapshot).mockResolvedValue({
      decision: { overallVerdict: 'TRAIN_HARD', confidenceTier: 'HIGH' },
      fatigue: { trainingCapacity: 'FULL' },
    } as never);
  });

  it.each(['PRESENTED', 'ACCEPTED', 'REJECTED'])(
    'opens a new proposal over a morning one %s, which did not know',
    async (status) => {
      const { repo } = await deps();
      const morning = { id: 'decision-old', status, createdAt: at('08:00') };
      vi.mocked(repo.findMorningRecalibrationDecision).mockResolvedValue(morning as never);

      const { created, presentation } = await revise();

      expect(created).toBe(true);
      expect(presentation?.why).toContain('60 min de foot');
      expect(vi.mocked(repo.expireDecision).mock.calls).toEqual(
        status === 'PRESENTED' ? [['decision-old']] : [],
      );
    },
  );

  it('asks once per activity', async () => {
    const { repo } = await deps();
    const since = { id: 'decision-new', status: 'REJECTED', createdAt: at('12:05') };
    vi.mocked(repo.findMorningRecalibrationDecision).mockResolvedValue(since as never);

    expect((await revise()).created).toBe(false);
    expect(repo.createCoachingDecision).not.toHaveBeenCalled();
  });

  it('says nothing of a stroll, nor with nothing left to do', async () => {
    const { prisma, repo } = await deps();
    const { loadOffPlan } = await import('./load-off-plan');
    const stroll = [{ type: 'HIKE', sport: null, minutes: 20, load: 8 }];
    vi.mocked(loadOffPlan).mockResolvedValueOnce({ ...match, today: stroll } as never);
    expect((await revise()).created).toBe(false);

    vi.mocked(prisma.plannedSession.count).mockResolvedValueOnce(0);
    vi.mocked(loadOffPlan).mockClear();
    expect((await revise()).created).toBe(false);
    expect(loadOffPlan).not.toHaveBeenCalled();
    expect(repo.createCoachingDecision).not.toHaveBeenCalled();
  });
});

describe('answering the proposal', () => {
  it('refuses a proposal its session no longer fits, and closes it', async () => {
    const { prisma, repo } = await deps();
    const { updatePlannedSession } = await import('@sharpit/server/lib/queries');
    vi.mocked(updatePlannedSession).mockClear();
    vi.mocked(repo.findCoachingDecisionById).mockResolvedValue({
      id: 'decision-1',
      status: 'PRESENTED',
      proposal: { sessionId: 'ps-run' },
      snapshotContext: { morningRecalibration: { lever: 'TRIM_WORK', why: 'x' } },
    } as never);
    vi.mocked(prisma.plannedSession.findFirst).mockResolvedValue(swim as never);

    const { answerMorningRecalibration } = await import('./service');
    await expect(
      answerMorningRecalibration('athlete-1', 'decision-1', { action: 'accept' }),
    ).resolves.toMatchObject({
      ok: false,
    });
    expect(updatePlannedSession).not.toHaveBeenCalled();
    expect(repo.expireDecision).toHaveBeenCalledWith('decision-1');
  });

  it('writes the lightened length into the run’s steps, not only its duration', async () => {
    const { prisma, repo } = await deps();
    const { updatePlannedSession } = await import('@sharpit/server/lib/queries');
    vi.mocked(repo.findCoachingDecisionById).mockResolvedValue({
      id: 'decision-1',
      status: 'PRESENTED',
      proposal: { sessionId: 'ps-run', intensity: 'RECOVERY', durationMin: 60, load: 40 },
      snapshotContext: {
        morningRecalibration: { lever: 'EASE', why: 'nuit courte' },
      },
    } as never);
    vi.mocked(prisma.plannedSession.findFirst).mockResolvedValue({
      type: 'RUN',
      durationMin: 80,
      intensity: 'ENDURANCE',
      endurancePrescription: {
        version: 1,
        sport: 'RUN',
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
              duration: { type: 'time', seconds: 3300 },
              target: { metric: 'pace', pctMin: 72.5, pctMax: 87.5 },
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
    } as never);

    const { answerMorningRecalibration } = await import('./service');
    await expect(
      answerMorningRecalibration('athlete-1', 'decision-1', { action: 'accept' }),
    ).resolves.toEqual({
      ok: true,
      sessionId: 'ps-run',
      decisionId: 'decision-new',
    });
    expect(updatePlannedSession).toHaveBeenCalledWith(
      'athlete-1',
      'ps-run',
      expect.objectContaining({
        durationMin: 60,
        intensity: 'RECOVERY',
        description: '15 min échauffement · 35 min récup · 10 min retour au calme',
        endurancePrescription: expect.objectContaining({ sport: 'RUN' }),
      }),
    );
  });
});

describe('another length, and an answer taken back (ADR-249)', () => {
  const step = (kind: string, minutes: number, pct?: [number, number]) => ({
    kind: 'step',
    step: {
      kind,
      duration: { type: 'time', seconds: minutes * 60 },
      target: pct ? { metric: 'pace', pctMin: pct[0], pctMax: pct[1] } : { metric: 'none' },
    },
  });
  const run = {
    ...swim,
    id: 'ps-run',
    type: 'RUN',
    title: 'Footing',
    durationMin: 60,
    load: 50,
    endurancePrescription: {
      version: 1,
      sport: 'RUN',
      blocks: [step('warmup', 10), step('interval', 45, [70, 80]), step('cooldown', 5)],
    },
    strengthPrescription: null,
  };

  /** Proposes on `run`, then answers what was proposed, as the database would give it back. */
  async function proposed() {
    vi.clearAllMocks();
    const { prisma, repo, snapshots, night } = await deps();
    const { loadOffPlan } = await import('./load-off-plan');
    vi.mocked(loadOffPlan).mockResolvedValue(null);
    vi.mocked(night.nightEvidenceReady).mockReturnValue(true);
    vi.mocked(prisma.plannedSession.findMany).mockResolvedValue([run] as never);
    vi.mocked(repo.findMorningRecalibrationDecision).mockResolvedValue(null);
    vi.mocked(snapshots.getOrBuildAthleteSnapshot).mockResolvedValue(recoverNight as never);
    const service = await import('./service');
    const { presentation } = await service.ensureMorningRecalibration('athlete-1', '2026-10-02');
    const { updatePlannedSession } = await import('@sharpit/server/lib/queries');
    const stored = () => structuredClone(vi.mocked(repo.createCoachingDecision).mock.lastCall![1]);
    const answer = async (
      status: string,
      session: object,
      given: Parameters<typeof service.answerMorningRecalibration>[2],
    ) => {
      vi.mocked(repo.findCoachingDecisionById).mockResolvedValue({
        ...stored(),
        id: 'decision-1',
        status,
      } as never);
      vi.mocked(prisma.plannedSession.findFirst).mockResolvedValue(session as never);
      return service.answerMorningRecalibration('athlete-1', 'decision-1', given);
    };
    const written = () => vi.mocked(updatePlannedSession).mock.lastCall?.[2] as object;
    return { presentation, answer, written, stored, repo, updatePlannedSession };
  }

  it('offers whole sessions from fifteen minutes to just under the plan', async () => {
    const { presentation } = await proposed();
    const lengths = presentation!.lengths!;

    expect(lengths.map(({ durationMin }) => durationMin)).toEqual([
      15, 20, 25, 30, 35, 40, 45, 50, 55,
    ]);
    expect(presentation!.advisedMin).toBe(45);
    for (const { durationMin, steps } of lengths) {
      expect(steps.reduce((sum, { seconds }) => sum + seconds, 0)).toBe(durationMin * 60);
    }
    const loads = lengths.map(({ load }) => load!);
    expect(loads).toEqual([...loads].sort((a, b) => a - b));
    expect(loads.at(-1)).toBeLessThan(run.load);
  });

  it('accepts the advised change on the decision itself', async () => {
    const { answer, repo } = await proposed();

    expect(await answer('PRESENTED', run, { action: 'accept' })).toMatchObject({
      decisionId: 'decision-1',
    });
    expect(repo.createCoachingDecision).toHaveBeenCalledTimes(1);
  });

  it('writes the length chosen, and keeps it in a decision of its own', async () => {
    const { answer, written, stored, repo } = await proposed();

    await expect(answer('PRESENTED', run, { action: 'accept', durationMin: 30 })).resolves.toEqual({
      ok: true,
      sessionId: 'ps-run',
      decisionId: 'decision-new',
    });
    expect(written()).toMatchObject({ durationMin: 30, intensity: 'RECOVERY' });
    expect(stored().snapshotContext.morningRecalibration).toMatchObject({
      toDurationMin: 30,
      advisedMin: 45,
      before: { durationMin: 60, title: 'Footing' },
    });
    expect(repo.recordDecisionAction).toHaveBeenCalledWith(
      'athlete-1',
      expect.objectContaining({ decisionId: 'decision-new', actionType: 'ACCEPTED' }),
    );
  });

  it('refuses a length that was never offered, and leaves the question open', async () => {
    const { answer, repo, updatePlannedSession } = await proposed();

    expect(await answer('PRESENTED', run, { action: 'accept', durationMin: 33 })).toMatchObject({
      ok: false,
    });
    expect(updatePlannedSession).not.toHaveBeenCalled();
    expect(repo.expireDecision).not.toHaveBeenCalled();
  });

  it('changes an accepted length from the session as planned, never from the eased one', async () => {
    const { answer, written } = await proposed();
    await answer('PRESENTED', run, { action: 'accept', durationMin: 30 });
    const eased = { ...run, ...written() };

    await answer('ACCEPTED', eased, { action: 'accept', durationMin: 50 });

    expect(written()).toMatchObject({ durationMin: 50 });
    const { load } = written() as { load: number };
    expect(load).toBeGreaterThan((eased as { load: number }).load);
  });

  it('puts the session back whole and asks again', async () => {
    const { answer, written, stored, repo } = await proposed();
    await answer('PRESENTED', run, { action: 'accept', durationMin: 30 });
    const eased = { ...run, ...written() };
    vi.mocked(repo.recordDecisionAction).mockClear();

    expect(await answer('ACCEPTED', eased, { action: 'undo' })).toMatchObject({ ok: true });

    expect(written()).toMatchObject({
      durationMin: 60,
      intensity: 'ENDURANCE',
      load: 50,
      title: 'Footing',
      endurancePrescription: run.endurancePrescription,
    });
    // The advice is back to its own length, and waits.
    expect(stored().snapshotContext.morningRecalibration).toMatchObject({ toDurationMin: 45 });
    expect(repo.recordDecisionAction).not.toHaveBeenCalled();
    expect(repo.expireDecision).toHaveBeenCalled();
  });

  it('never writes over a session changed or done since', async () => {
    const { answer, written, updatePlannedSession } = await proposed();
    await answer('PRESENTED', run, { action: 'accept' });
    const eased = { ...run, ...written() };
    vi.mocked(updatePlannedSession).mockClear();

    for (const since of [{ durationMin: 25 }, { description: 'Mes notes' }, { completed: true }]) {
      expect(await answer('ACCEPTED', { ...eased, ...since }, { action: 'undo' })).toMatchObject({
        ok: false,
      });
    }
    expect(updatePlannedSession).not.toHaveBeenCalled();
  });

  it('opens a refused proposal again without touching the session', async () => {
    const { answer, repo, updatePlannedSession } = await proposed();

    expect(await answer('REJECTED', run, { action: 'undo' })).toMatchObject({
      ok: true,
      decisionId: 'decision-new',
    });
    expect(updatePlannedSession).not.toHaveBeenCalled();
    expect(repo.recordDecisionAction).not.toHaveBeenCalled();
  });
});
