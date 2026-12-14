import { beforeEach, describe, expect, it, vi } from 'vitest';

const { isGuestAthlete } = vi.hoisted(() => ({ isGuestAthlete: vi.fn() }));
vi.mock('@sharpit/server/lib/auth/guest-athlete', () => ({ isGuestAthlete }));

const { claimProviderAccount } = await import('./provider-account-owner');

describe('claimProviderAccount', () => {
  const release = vi.fn();
  beforeEach(() => {
    release.mockReset();
    isGuestAthlete.mockReset();
  });

  it('links an account nobody holds, or the athlete already holds', async () => {
    expect(await claimProviderAccount(null, 'a1', release)).toBe(true);
    expect(await claimProviderAccount({ athleteId: 'a1' }, 'a1', release)).toBe(true);
    expect(release).not.toHaveBeenCalled();
  });

  it('takes the account from an unclaimed guest', async () => {
    isGuestAthlete.mockResolvedValue(true);
    expect(await claimProviderAccount({ athleteId: 'guest1' }, 'a1', release)).toBe(true);
    expect(release).toHaveBeenCalledWith('guest1');
  });

  it('leaves a real account its link', async () => {
    isGuestAthlete.mockResolvedValue(false);
    expect(await claimProviderAccount({ athleteId: 'a2' }, 'a1', release)).toBe(false);
    expect(release).not.toHaveBeenCalled();
  });
});
