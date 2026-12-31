import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

vi.mock('server-only', () => ({}));
vi.mock('@sharpit/server/lib/auth/current-athlete', () => ({
  getCurrentAthleteId: vi.fn().mockResolvedValue('athlete-1'),
}));
vi.mock('@sharpit/server/lib/queries', () => ({
  getAthleteProfile: vi
    .fn()
    .mockResolvedValue({ id: 'athlete-1', displayMode: 'essential', tier: 'PRO' }),
  upsertAthleteProfile: vi.fn(),
}));

async function get(headers: Record<string, string> = {}) {
  const { GET } = await import('./handler');
  return GET(new NextRequest('https://sharpit.app/api/athlete-profile', { headers }));
}

describe('GET /api/athlete-profile', () => {
  beforeEach(() => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
  });

  it('gives the web session its tier cookie', async () => {
    const response = await get({ cookie: '__session=web' });
    expect(response.status).toBe(200);
    expect(response.headers.get('set-cookie')).toContain('sharpit.access-tier=PRO');
  });

  it('never sets a cookie for a Bearer client, the tier stays in the body', async () => {
    const response = await get({ authorization: 'Bearer token' });
    expect(response.status).toBe(200);
    expect(response.headers.get('set-cookie')).toBeNull();
    expect((await response.json()).tier).toBe('PRO');
  });

  it('says a brand-new athlete, with no profile row yet, still owes the first-login wizard', async () => {
    const { getAthleteProfile } = await import('@sharpit/server/lib/queries');
    vi.mocked(getAthleteProfile).mockResolvedValueOnce(null);

    const body = await (await get({ authorization: 'Bearer token' })).json();

    expect(body).toHaveProperty('onboardingCompletedAt', null);
  });
});

vi.mock('@sharpit/server/lib/coach/context/coach-context', () => ({
  invalidateCoachContext: vi.fn(),
}));
vi.mock('@sharpit/server/lib/journal/wellness-checkin', () => ({
  todayTrainingDayIdForAthlete: vi.fn().mockResolvedValue('2026-11-30'),
}));
vi.mock('@sharpit/db/client', () => ({
  prisma: { featureSet: { updateMany: vi.fn().mockResolvedValue({ count: 0 }) } },
}));

async function patch(body: unknown) {
  const { PATCH } = await import('./handler');
  return PATCH(
    new NextRequest('https://sharpit.app/api/athlete-profile', {
      method: 'PATCH',
      body: JSON.stringify(body),
      headers: { authorization: 'Bearer token' },
    }),
  );
}

describe('PATCH /api/athlete-profile — heart-rate zone method', () => {
  beforeEach(async () => {
    vi.clearAllMocks();
    const { upsertAthleteProfile } = await import('@sharpit/server/lib/queries');
    vi.mocked(upsertAthleteProfile).mockResolvedValue({ id: 'athlete-1', tier: 'PRO' } as never);
  });

  it('from today: keeps the old method before today and recomputes sessions from today', async () => {
    const { upsertAthleteProfile } = await import('@sharpit/server/lib/queries');
    const { prisma } = await import('@sharpit/db/client');

    const response = await patch({ hrZoneMethod: 'HR_RESERVE', hrZoneMethodScope: 'fromToday' });

    expect(response.status).toBe(200);
    expect(upsertAthleteProfile).toHaveBeenCalledWith('athlete-1', {
      hrZoneMethod: 'HR_RESERVE',
      hrZoneMethodSince: '2026-11-30',
      hrZoneMethodBefore: 'LTHR',
    });
    expect(prisma.featureSet.updateMany).toHaveBeenCalledWith({
      where: {
        athleteId: 'athlete-1',
        category: 'SESSION',
        status: 'COMPUTED',
        trainingDayId: { gte: '2026-11-30' },
      },
      data: { status: 'INVALIDATED' },
    });
  });

  it('defaults to the whole history and recomputes every session', async () => {
    const { upsertAthleteProfile } = await import('@sharpit/server/lib/queries');
    const { prisma } = await import('@sharpit/db/client');

    await patch({ hrZoneMethod: 'MAX_HR' });

    expect(upsertAthleteProfile).toHaveBeenCalledWith('athlete-1', {
      hrZoneMethod: 'MAX_HR',
      hrZoneMethodSince: null,
      hrZoneMethodBefore: null,
    });
    expect(prisma.featureSet.updateMany).toHaveBeenCalledWith({
      where: { athleteId: 'athlete-1', category: 'SESSION', status: 'COMPUTED' },
      data: { status: 'INVALIDATED' },
    });
  });

  it('rejects an unknown method', async () => {
    const response = await patch({ hrZoneMethod: 'KARVONEN' });
    expect(response.status).toBe(400);
  });

  it('recomputes nothing when the method is unchanged', async () => {
    const { prisma } = await import('@sharpit/db/client');
    await patch({ hrZoneMethod: 'LTHR', hrZoneMethodScope: 'fromToday' });
    expect(prisma.featureSet.updateMany).not.toHaveBeenCalled();
  });
});

describe('PATCH /api/athlete-profile — the heaviest dumbbell', () => {
  const home = { version: 1, strengthVenue: 'home', owned: ['strength_dumbbells'] };

  it('stays when an app that does not know it saves the kit, and goes when taken back', async () => {
    const { getAthleteProfile, upsertAthleteProfile } = await import('@sharpit/server/lib/queries');
    vi.mocked(upsertAthleteProfile).mockResolvedValue({ id: 'athlete-1', tier: 'PRO' } as never);
    vi.mocked(getAthleteProfile).mockResolvedValue({
      equipment: { ...home, maxDumbbellKg: 21 },
    } as never);
    const saved = () => vi.mocked(upsertAthleteProfile).mock.lastCall?.[1].equipment;

    await patch({ equipment: { ...home, owned: ['strength_dumbbells', 'strength_bands'] } });
    expect(saved()).toMatchObject({ maxDumbbellKg: 21 });
    await patch({ equipment: { ...home, maxDumbbellKg: 24 } });
    expect(saved()).toMatchObject({ maxDumbbellKg: 24 });
    await patch({ equipment: { ...home, maxDumbbellKg: null } });
    expect(saved()).not.toHaveProperty('maxDumbbellKg');
  });
});
