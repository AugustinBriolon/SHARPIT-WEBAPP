import { NextRequest, NextResponse } from 'next/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const clerk = vi.hoisted(() => ({ auth: vi.fn() }));
const ticket = vi.hoisted(() => ({ createSignInTicket: vi.fn() }));
const athlete = vi.hoisted(() => ({ getCurrentAthleteId: vi.fn() }));
const consent = vi.hoisted(() => ({ requireProviderConnectConsent: vi.fn() }));
const authorize = vi.hoisted(() => ({ nativeOAuthAuthorize: vi.fn() }));
const state = vi.hoisted(() => ({ createConnectState: vi.fn() }));

vi.mock('@clerk/nextjs/server', () => clerk);
vi.mock('@sharpit/app/lib/auth/sign-in-ticket', () => ticket);
vi.mock('@sharpit/server/lib/auth/current-athlete', () => athlete);
vi.mock('@sharpit/server/lib/privacy/consent-store', () => consent);
vi.mock('@sharpit/server/lib/integrations/native-oauth-authorize', () => authorize);
vi.mock('@sharpit/server/lib/integrations/oauth-state', () => state);

const { createNativeOAuthHandoffPost } = await import('./handler');

const request = () => new NextRequest('http://api.test/api/v1/strava/handoff', { method: 'POST' });

describe('native OAuth hand-off', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    consent.requireProviderConnectConsent.mockResolvedValue(null);
    state.createConnectState.mockReturnValue('signed-state');
    authorize.nativeOAuthAuthorize.mockReturnValue({
      redirectUri: 'http://api.test/api/strava/callback',
      url: (signed: string) => `https://strava.test/authorize?state=${signed}`,
    });
  });

  it('signs an account in with a one-time ticket', async () => {
    clerk.auth.mockResolvedValue({ userId: 'user_1' });
    ticket.createSignInTicket.mockResolvedValue('ticket_1');
    const body = await (await createNativeOAuthHandoffPost('strava')(request())).json();
    expect(body.url).toContain('ticket_1');
    expect(state.createConnectState).not.toHaveBeenCalled();
  });

  it("sends a guest straight to the provider, the state naming the guest's profile", async () => {
    clerk.auth.mockResolvedValue({ userId: null });
    athlete.getCurrentAthleteId.mockResolvedValue('guest-athlete');
    const response = await createNativeOAuthHandoffPost('strava')(request());
    expect(await response.json()).toEqual({
      apiVersion: 1,
      url: 'https://strava.test/authorize?state=signed-state',
    });
    expect(state.createConnectState).toHaveBeenCalledWith({
      provider: 'strava',
      athleteId: 'guest-athlete',
      returnTo: '/connect/strava/callback',
      dataClass: null,
      webOrigin: 'http://api.test',
      redirectUri: 'http://api.test/api/strava/callback',
    });
    expect(ticket.createSignInTicket).not.toHaveBeenCalled();
  });

  it('refuses a caller that is neither an account nor a living guest', async () => {
    clerk.auth.mockResolvedValue({ userId: null });
    athlete.getCurrentAthleteId.mockRejectedValue(new Error('no session'));
    expect((await createNativeOAuthHandoffPost('strava')(request())).status).toBe(401);
  });

  it('holds a guest without the health consent', async () => {
    clerk.auth.mockResolvedValue({ userId: null });
    athlete.getCurrentAthleteId.mockResolvedValue('guest-athlete');
    consent.requireProviderConnectConsent.mockResolvedValue(
      NextResponse.json({ code: 'provider_consent_required' }, { status: 403 }),
    );
    expect((await createNativeOAuthHandoffPost('strava')(request())).status).toBe(403);
    expect(state.createConnectState).not.toHaveBeenCalled();
  });

  it('says so when the provider is switched off', async () => {
    clerk.auth.mockResolvedValue({ userId: null });
    athlete.getCurrentAthleteId.mockResolvedValue('guest-athlete');
    authorize.nativeOAuthAuthorize.mockReturnValue(null);
    expect((await createNativeOAuthHandoffPost('strava')(request())).status).toBe(503);
  });
});
