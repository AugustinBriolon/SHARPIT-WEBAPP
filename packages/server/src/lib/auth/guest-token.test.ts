import { describe, expect, it } from 'vitest';
import {
  guestIdForToken,
  guestTokenFromAuthorization,
  isGuestAllowedRequest,
  isGuestToken,
} from './guest-token';

const TOKEN = `sg_${'a'.repeat(43)}`;

describe('guest token', () => {
  it('reads a guest token from a Bearer and nothing else', () => {
    expect(guestTokenFromAuthorization(`Bearer ${TOKEN}`)).toBe(TOKEN);
    expect(guestTokenFromAuthorization('Bearer eyJhbGciOi.clerk.jwt')).toBeNull();
    expect(guestTokenFromAuthorization(`Bearer ${TOKEN}x`)).toBeNull();
    expect(guestTokenFromAuthorization(null)).toBeNull();
    expect(isGuestToken('sg_short')).toBe(false);
  });

  it('stores a hash, never the token', async () => {
    const id = await guestIdForToken(TOKEN);
    expect(id).toMatch(/^guest_[0-9a-f]{64}$/);
    expect(id).not.toContain(TOKEN);
    expect(await guestIdForToken(TOKEN)).toBe(id);
  });

  it("opens the first run's routes and no other", () => {
    expect(isGuestAllowedRequest('PATCH', '/api/v1/athlete-profile')).toBe(true);
    expect(isGuestAllowedRequest('POST', '/api/v1/coach/plan')).toBe(true);
    expect(isGuestAllowedRequest('GET', '/api/v1/coach/plan/jobs/job_1')).toBe(true);
    expect(isGuestAllowedRequest('POST', '/api/v1/privacy/consent')).toBe(true);
    expect(isGuestAllowedRequest('POST', '/api/v1/health-workouts')).toBe(true);
    expect(isGuestAllowedRequest('POST', '/api/v1/health-samples')).toBe(true);
    expect(isGuestAllowedRequest('POST', '/api/v1/apple-health/link')).toBe(true);
    for (const provider of ['strava', 'garmin', 'withings', 'google']) {
      expect(isGuestAllowedRequest('POST', `/api/v1/${provider}/handoff`)).toBe(true);
      expect(isGuestAllowedRequest('POST', `/api/v1/${provider}/disconnect`)).toBe(true);
    }
    expect(isGuestAllowedRequest('POST', '/api/v1/sync')).toBe(true);
    expect(isGuestAllowedRequest('DELETE', '/api/v1/goals/goal_1')).toBe(true);
    expect(isGuestAllowedRequest('PATCH', '/api/v1/goals/goal_1')).toBe(false);
    expect(isGuestAllowedRequest('DELETE', '/api/v1/physical-notes/note_1')).toBe(true);
    expect(isGuestAllowedRequest('GET', '/api/v1/physical-notes')).toBe(false);
    expect(isGuestAllowedRequest('GET', '/api/v1/sync-status')).toBe(true);
    for (const [method, path] of [
      ['POST', '/api/v1/coach/plan/insert'],
      ['POST', '/api/coach/chat'],
      ['POST', '/api/v1/privacy/delete'],
      ['GET', '/api/v1/privacy/export'],
      ['GET', '/api/v1/goals'],
      ['DELETE', '/api/v1/athlete-profile'],
      ['POST', '/api/v1/onboarding/complete'],
      ['POST', '/api/v1/onboarding/claim'],
      ['POST', '/api/v1/billing/apple/transactions'],
      ['GET', '/api/v1/today'],
      ['POST', '/api/v1/strava/backfill'],
      ['GET', '/api/v1/strava/handoff'],
      ['POST', '/api/v1/renpho/handoff'],
      ['PATCH', '/api/athlete-profile'],
    ]) {
      expect(isGuestAllowedRequest(method, path), `${method} ${path}`).toBe(false);
    }
  });
});
