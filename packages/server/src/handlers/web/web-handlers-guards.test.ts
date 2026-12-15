import { beforeEach, describe, expect, it, vi } from 'vitest';

const state = vi.hoisted(() => ({ admin: false, demo: false }));

vi.mock('@sharpit/db/athlete-scope', () => ({
  acrossAthletes: (_reason: string, work: () => unknown) => work(),
}));
vi.mock('@sharpit/app/lib/next/await-request', () => ({ awaitRequest: async () => {} }));
vi.mock('@sharpit/app/lib/auth/admin', () => ({ isCurrentUserAdmin: async () => state.admin }));
vi.mock('@sharpit/app/lib/demo/demo-session', () => ({ isDemoSession: async () => state.demo }));
vi.mock('@sharpit/server/lib/auth/current-athlete', () => ({
  getCurrentAthleteId: async () => 'ath-demo',
}));
vi.mock('@sharpit/server/lib/web/admin-athletes', () => ({
  loadAdminAthletes: async () => [{ id: 'ath-1' }],
}));
vi.mock('@sharpit/server/lib/admin/queries', () => ({
  loadCostOverview: async () => ({ aiTotalUsd: 1 }),
  loadAiReferrals: async () => ({ total: 4 }),
}));
vi.mock('@sharpit/server/lib/product-events/product-funnel', () => ({
  FUNNEL_COHORT_DAYS: 56,
  loadProductFunnel: async () => ({ signedUp: 3 }),
}));
vi.mock('@sharpit/server/lib/web/demo-coach-transcript', () => ({
  loadDemoCoachTranscript: async () => ({ title: 'Démo', messages: [] }),
}));

describe('web page reads on api.', () => {
  beforeEach(() => {
    Object.assign(state, { admin: false, demo: false });
  });

  it('hides the admin athlete list from anyone but an admin', async () => {
    const { GET } = await import('./admin-athletes/handler');
    expect((await GET()).status).toBe(404);
    state.admin = true;
    const response = await GET();
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual([{ id: 'ath-1' }]);
  });

  it('hides the cost overview from anyone but an admin', async () => {
    const { GET } = await import('./admin-costs/handler');
    expect((await GET()).status).toBe(404);
    state.admin = true;
    expect(await (await GET()).json()).toEqual({ aiTotalUsd: 1 });
  });

  it('hides the sign-up funnel from anyone but an admin', async () => {
    const { GET } = await import('./admin-funnel/handler');
    expect((await GET()).status).toBe(404);
    state.admin = true;
    expect(await (await GET()).json()).toEqual({ signedUp: 3, cohortDays: 56 });
  });

  it('hides the AI-referral counts from anyone but an admin', async () => {
    const { GET } = await import('./admin-ai-referrals/handler');
    expect((await GET()).status).toBe(404);
    state.admin = true;
    expect(await (await GET()).json()).toEqual({ total: 4 });
  });

  it('serves the seeded coach transcript to the demo account only', async () => {
    const { GET } = await import('./demo-coach-transcript/handler');
    expect((await GET()).status).toBe(404);
    state.demo = true;
    expect(await (await GET()).json()).toEqual({ title: 'Démo', messages: [] });
  });
});
