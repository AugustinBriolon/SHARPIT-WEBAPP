import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest, NextResponse } from 'next/server';

const state = vi.hoisted(() => ({
  afterCallbacks: [] as (() => Promise<void>)[],
  updates: [] as Record<string, unknown>[],
  pushes: [] as unknown[],
  generation: null as null | (() => Promise<unknown>),
}));

vi.mock('next/server', async (importOriginal) => {
  const actual = await importOriginal<typeof import('next/server')>();
  return {
    ...actual,
    after: (callback: () => Promise<void>) => state.afterCallbacks.push(callback),
  };
});

vi.mock('@sharpit/server/lib/auth/current-athlete', () => ({
  getCurrentAthleteId: vi.fn().mockResolvedValue('athlete-1'),
}));

vi.mock('@sharpit/server/handlers/coach/plan/handler', () => ({
  admitPlanRequest: vi.fn(async () => ({
    ok: true,
    athleteId: 'athlete-1',
    plan: { goalId: 'goal-1' },
    budgetWarning: false,
  })),
  preparePlan: vi.fn(async () => ({
    prompt: 'p',
    days: 7,
    start: new Date('2026-12-21T00:00:00'),
    facts: [{ kind: 'recovery', value: 71 }],
  })),
  generatePlan: vi.fn(
    async (
      _athleteId: string,
      _prepared: unknown,
      progress: { onPartial: (v: unknown) => void; onWritten: () => void },
    ) => {
      progress.onPartial({ sessions: [{ title: 'Footing', dayOffset: 2 }] });
      progress.onWritten();
      return state.generation!();
    },
  ),
}));

vi.mock('@sharpit/server/lib/coach/plan/plan-jobs', () => ({
  isPlanJobStoreConfigured: () => true,
  createPlanJob: vi.fn(async () => ({ id: 'job-1', status: 'running', drafts: [] })),
  updatePlanJob: vi.fn(async (_athleteId: string, _id: string, patch: Record<string, unknown>) => {
    // The first draft is the slow one: it must still land before the week that follows it.
    await new Promise((done) => setTimeout(done, patch.stage === 'writing' ? 20 : 0));
    state.updates.push(patch);
  }),
  getPlanJob: vi.fn(async (_athleteId: string, id: string) =>
    id === 'job-1' ? { id, status: 'ready' } : null,
  ),
  getLatestPlanJob: vi.fn(async () => ({ id: 'job-1', status: 'running' })),
}));

const prefs = vi.hoisted(() => ({ value: null as object | null }));
vi.mock('@sharpit/db/client', () => ({
  prisma: {
    athleteProfile: {
      findUnique: vi.fn(async () => ({ notificationPrefs: prefs.value, deletedAt: null })),
    },
  },
}));

const claims = vi.hoisted(() => new Set<string>());
vi.mock('@sharpit/server/lib/redis', () => ({
  redis: {
    set: vi.fn(async (key: string) => (claims.has(key) ? null : (claims.add(key), 'OK'))),
    del: vi.fn(async (key: string) => claims.delete(key)),
  },
}));

vi.mock('@sharpit/server/lib/push/athlete-push', () => ({
  sendPushToAthlete: vi.fn(async (_athleteId: string, payload: unknown) => {
    state.pushes.push(payload);
    return { sent: 1, failed: 0, deactivated: 0 };
  }),
}));

const request = () =>
  new NextRequest('https://api.sharpit.app/api/v1/coach/plan/jobs', { method: 'POST', body: '{}' });

describe('background plan generation', () => {
  beforeEach(() => {
    state.afterCallbacks = [];
    state.updates = [];
    state.pushes = [];
    prefs.value = null;
    claims.clear();
  });

  it('answers at once, then stores the week and tells the athlete it is ready', async () => {
    state.generation = async () => ({ sessions: [{ title: 'Footing' }, { title: 'Seuil' }] });
    const { POST } = await import('./handler');

    const response = await POST(request());
    expect(response.status).toBe(202);
    expect(await response.json()).toMatchObject({ job: { id: 'job-1', status: 'running' } });

    await state.afterCallbacks[0]!();
    expect(state.updates.at(-1)).toMatchObject({ status: 'ready' });
    expect(state.pushes[0]).toMatchObject({
      url: '/plan/generator',
      aps: {
        alert: {
          title: '📅 Ta semaine est prête',
          body: '2 séances t’attendent. Garde celles qui te vont, puis ajoute-les.',
        },
      },
    });
  });

  it('says where it is and what it read, in order, the finished week last', async () => {
    state.generation = async () => ({ sessions: [{ title: 'Footing' }] });
    const { POST } = await import('./handler');
    await POST(request());
    await state.afterCallbacks[0]!();

    expect(state.updates.map((update) => update.status ?? update.stage)).toEqual([
      'thinking',
      'writing',
      'checking',
      'ready',
    ]);
    expect(state.updates[0]).toMatchObject({
      facts: [{ kind: 'recovery', value: 71 }],
      startDate: '2026-12-21',
      days: 7,
    });
    expect(state.updates[1]).toMatchObject({ drafts: [{ title: 'Footing', date: '2026-12-23' }] });
  });

  it('says a week is ready once, and not to an athlete who switched plan pushes off', async () => {
    const { tellAthleteTheWeekIsReady } = await import('./handler');
    const plan = { sessions: [{ title: 'Footing' }] } as never;
    await tellAthleteTheWeekIsReady('athlete-1', 'job-2', plan);
    await tellAthleteTheWeekIsReady('athlete-1', 'job-2', plan);
    expect(state.pushes).toHaveLength(1);

    prefs.value = { version: 1, sessionReminder: false };
    await tellAthleteTheWeekIsReady('athlete-1', 'job-3', plan);
    expect(state.pushes).toHaveLength(1);
  });

  it('stores why a generation failed, and sends no push', async () => {
    state.generation = async () => {
      throw new Error('No object generated: response did not match schema.');
    };
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const { POST } = await import('./handler');

    await POST(request());
    await state.afterCallbacks[0]!();

    expect(state.updates.at(-1)).toMatchObject({ status: 'failed' });
    expect(String(state.updates.at(-1)?.error)).toContain('pas pu terminer ta semaine');
    expect(state.pushes).toHaveLength(0);
  });

  it('reads a job back by id', async () => {
    const { getJob } = await import('./handler');
    const found = await getJob(request(), { params: Promise.resolve({ id: 'job-1' }) });
    const missing = await getJob(request(), { params: Promise.resolve({ id: 'nope' }) });
    expect(found.status).toBe(200);
    expect(missing).toBeInstanceOf(NextResponse);
    expect(missing.status).toBe(404);
  });
});
