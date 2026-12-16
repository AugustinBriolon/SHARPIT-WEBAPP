import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest, NextResponse } from 'next/server';

const created = vi.hoisted(() => ({ bodies: [] as unknown[], fail: false }));

vi.mock('@sharpit/server/lib/auth/current-athlete', () => ({
  getCurrentAthleteId: vi.fn().mockResolvedValue('athlete-1'),
}));

vi.mock('@sharpit/server/handlers/planned-sessions/handler', () => ({
  createPlannedSessionFromBody: vi.fn(async (_athleteId: string, body: unknown) => {
    if (created.fail) {
      return { response: NextResponse.json({ error: 'rejected' }, { status: 422 }) };
    }
    created.bodies.push(body);
    return { session: { id: `s${created.bodies.length}` } };
  }),
}));

const trips = vi.hoisted(() => ({ listRestrictionsOverlapping: vi.fn() }));
vi.mock('@sharpit/server/lib/travel-context/service', () => trips);
vi.mock('@sharpit/db/client', () => ({ prisma: {} }));
vi.mock('@sharpit/server/lib/product-events/product-events', () => ({
  recordProductEvent: vi.fn(),
}));

const squat = {
  sets: [{ exercise: 'Squat', intent: 'STRENGTH', pattern: 'SQUAT', sets: 4, reps: 6 }],
};

function session(overrides: Record<string, unknown> = {}) {
  return {
    date: '2026-09-28',
    startTime: null,
    type: 'RUN',
    intensity: 'ENDURANCE',
    title: 'Footing',
    description: 'Footing en aisance respiratoire',
    durationMin: 45,
    load: 40,
    decisionId: null,
    ...overrides,
  };
}

async function insert(body: unknown) {
  const { POST } = await import('./handler');
  return POST(
    new NextRequest('https://api.sharpit.app/api/v1/coach/plan/insert', {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  );
}

vi.mock('@sharpit/server/lib/access/require-pro', () => ({
  PRO_REQUIRED: 'pro_required',
  requirePro: vi.fn().mockResolvedValue(null),
  proRequiredBody: (nextFreeWeek: Date | null = null) =>
    nextFreeWeek
      ? { error: 'pro_required', nextFreeWeekAt: nextFreeWeek.toISOString() }
      : { error: 'pro_required' },
}));

const freeWeek = vi.hoisted(() => ({ claim: vi.fn(), release: vi.fn() }));

vi.mock('@sharpit/server/lib/access/free-week', () => ({
  claimFreeWeek: freeWeek.claim,
  releaseFreeWeek: freeWeek.release,
}));

describe('coach plan insert', () => {
  beforeEach(() => {
    created.bodies = [];
    created.fail = false;
    trips.listRestrictionsOverlapping.mockResolvedValue([]);
  });

  it('stores a strength session with its prescription and a summary for description', async () => {
    const response = await insert({
      goalId: 'goal-1',
      sessions: [
        session(),
        session({
          type: 'STRENGTH',
          intensity: 'TEMPO',
          title: 'Force',
          description: '',
          strengthPrescription: squat,
        }),
      ],
    });

    expect(response.status).toBe(201);
    expect(await response.json()).toEqual({ created: 2, ids: ['s1', 's2'] });
    const strength = created.bodies[1] as {
      strengthPrescription: { sets: unknown[] };
      description: string;
      goalId: string;
    };
    expect(strength.strengthPrescription.sets).toHaveLength(1);
    expect(strength.description).toBeTruthy();
    expect(strength.goalId).toBe('goal-1');
  });

  it('refuses the whole week before writing when one session cannot be stored', async () => {
    const response = await insert({
      sessions: [
        session(),
        session({ type: 'STRENGTH', description: '', strengthPrescription: null }),
      ],
    });

    expect(response.status).toBe(400);
    expect(await response.json()).toMatchObject({ index: 1 });
    expect(created.bodies).toHaveLength(0);
  });

  it('refuses a ride on a trip declared without a bike, and the automatic week goes without it', async () => {
    trips.listRestrictionsOverlapping.mockResolvedValue([
      {
        locationLabel: 'Angers',
        startDate: new Date('2026-12-21T00:00:00.000Z'),
        endDate: new Date('2026-12-27T00:00:00.000Z'),
        trainingConstraint: 'FULL',
        allowedDisciplines: ['RUN', 'STRENGTH', 'MOBILITY'],
      },
    ]);
    const sessions = [
      session({ date: '2026-12-22' }),
      session({ date: '2026-12-23', type: 'SWIM', title: 'Nage' }),
    ];

    const refused = await insert({ sessions });
    expect(refused.status).toBe(422);
    expect(await refused.json()).toMatchObject({ indexes: [1] });
    expect(created.bodies).toHaveLength(0);

    const { insertGeneratedWeek } = await import('./handler');
    const automatic = await insertGeneratedWeek('athlete-1', { sessions } as never, {
      skipsForbidden: true,
    });
    expect(automatic).toEqual({ ids: ['s1'] });
  });

  it('rejects a malformed body', async () => {
    const response = await insert({ sessions: [] });
    expect(response.status).toBe(400);
  });

  it('passes a Gate refusal through', async () => {
    created.fail = true;
    const response = await insert({ sessions: [session({ decisionId: 'd1' })] });
    expect(response.status).toBe(422);
  });
});

describe('coach plan insert · the free week (ADR-193)', () => {
  beforeEach(async () => {
    created.bodies = [];
    created.fail = false;
    freeWeek.claim.mockReset();
    freeWeek.release.mockReset();
    const { requirePro } = await import('@sharpit/server/lib/access/require-pro');
    vi.mocked(requirePro).mockResolvedValueOnce(
      NextResponse.json({ error: 'pro_required' }, { status: 403 }),
    );
  });

  it('never spends a free week on a Pro athlete', async () => {
    const { requirePro } = await import('@sharpit/server/lib/access/require-pro');
    vi.mocked(requirePro).mockReset().mockResolvedValue(null);
    expect((await insert({ sessions: [session()] })).status).toBe(201);
    expect(freeWeek.claim).not.toHaveBeenCalled();
  });

  it('lets a Free athlete keep the week while their free week is open', async () => {
    freeWeek.claim.mockResolvedValue({ ok: true, previous: null });

    const response = await insert({ goalId: 'goal-1', sessions: [session()] });

    expect(response.status).toBe(201);
    expect(created.bodies).toHaveLength(1);
    expect(freeWeek.release).not.toHaveBeenCalled();
  });

  it('refuses a second week in the month, writes nothing and says when the next opens', async () => {
    const nextAt = new Date('2027-01-03T10:00:00Z');
    freeWeek.claim.mockResolvedValue({ ok: false, nextAt });

    const response = await insert({ goalId: 'goal-1', sessions: [session()] });

    expect(response.status).toBe(403);
    expect(await response.json()).toEqual({
      error: 'pro_required',
      nextFreeWeekAt: nextAt.toISOString(),
    });
    expect(created.bodies).toEqual([]);
  });

  it('gives the free week back when the week could not be stored', async () => {
    const previous = new Date('2026-10-01T00:00:00Z');
    freeWeek.claim.mockResolvedValue({ ok: true, previous });
    created.fail = true;

    const response = await insert({ sessions: [session({ decisionId: 'd1' })] });

    expect(response.status).toBe(422);
    expect(freeWeek.release).toHaveBeenCalledWith('athlete-1', previous);
  });

  it('does not spend the free week on a malformed body', async () => {
    expect((await insert({ sessions: [] })).status).toBe(400);
    expect(freeWeek.claim).not.toHaveBeenCalled();
  });
});
