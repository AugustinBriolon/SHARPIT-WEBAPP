import { beforeEach, describe, expect, it, vi } from 'vitest';
import { PrismaClientKnownRequestError } from '@prisma/client/runtime/library';

const db = vi.hoisted(() => ({
  prisma: {
    athleteProfile: {
      create: vi.fn(),
      findUnique: vi.fn(),
      findMany: vi.fn(),
      update: vi.fn(),
    },
  },
}));
const deletion = vi.hoisted(() => ({ eraseAthleteData: vi.fn() }));
const providers = vi.hoisted(() => ({
  revokeAllProviderAccess: vi.fn(),
  endGarminRegistration: vi.fn(),
}));
const events = vi.hoisted(() => ({ recordProductEvent: vi.fn() }));

vi.mock('@sharpit/db/client', () => db);
vi.mock('@sharpit/server/lib/privacy/account-deletion', () => deletion);
vi.mock('@sharpit/server/lib/product-events/product-events', () => events);
vi.mock('@sharpit/server/lib/integrations/provider-revocation', () => ({
  revokeAllProviderAccess: providers.revokeAllProviderAccess,
}));
vi.mock('@sharpit/server/lib/integrations/garmin/garmin-sync', () => ({
  endGarminRegistration: providers.endGarminRegistration,
}));

const {
  GUEST_TTL_MS,
  claimGuestAthlete,
  createGuestAthlete,
  findGuestAthleteId,
  isGuestAthlete,
  purgeExpiredGuests,
} = await import('./guest-athlete');
const { guestIdForToken, isGuestToken } = await import('./guest-token');

const profile = db.prisma.athleteProfile;
const NOW = new Date('2026-12-13T12:00:00Z');
const fresh = new Date(NOW.getTime() - 60_000);
const stale = new Date(NOW.getTime() - GUEST_TTL_MS - 1);

describe('guest athlete', () => {
  beforeEach(() => vi.clearAllMocks());

  it('creates a profile keyed by the hash of a token it hands out once', async () => {
    const { token } = await createGuestAthlete();
    expect(isGuestToken(token)).toBe(true);
    expect(profile.create).toHaveBeenCalledWith({
      data: { clerkUserId: await guestIdForToken(token) },
    });
  });

  it('resolves a living guest and no expired or deleted one', async () => {
    const { token } = await createGuestAthlete();
    profile.findUnique.mockResolvedValueOnce({ id: 'g1', createdAt: fresh, deletedAt: null });
    expect(await findGuestAthleteId(token, NOW)).toBe('g1');
    profile.findUnique.mockResolvedValueOnce({ id: 'g1', createdAt: stale, deletedAt: null });
    expect(await findGuestAthleteId(token, NOW)).toBeNull();
    profile.findUnique.mockResolvedValueOnce({ id: 'g1', createdAt: fresh, deletedAt: NOW });
    expect(await findGuestAthleteId(token, NOW)).toBeNull();
    profile.findUnique.mockResolvedValueOnce(null);
    expect(await findGuestAthleteId(token, NOW)).toBeNull();
  });

  it("hands the guest's profile to a new Clerk user", async () => {
    const { token } = await createGuestAthlete();
    profile.findUnique
      .mockResolvedValueOnce({ id: 'g1', createdAt: fresh })
      .mockResolvedValueOnce(null);
    expect(await claimGuestAthlete(token, 'user_1', NOW)).toBe('claimed');
    expect(profile.update).toHaveBeenCalledWith({
      where: { clerkUserId: await guestIdForToken(token) },
      data: { clerkUserId: 'user_1' },
    });
    expect(events.recordProductEvent).toHaveBeenCalledWith('g1', 'signed_up');
    expect(deletion.eraseAthleteData).not.toHaveBeenCalled();
  });

  it('never overwrites an existing account: the guest is erased instead', async () => {
    const { token } = await createGuestAthlete();
    profile.findUnique
      .mockResolvedValueOnce({ id: 'g1', createdAt: fresh })
      .mockResolvedValueOnce({ id: 'a1', createdAt: stale, onboardingCompletedAt: null });
    expect(await claimGuestAthlete(token, 'user_1', NOW)).toBe('account_exists');
    profile.findUnique
      .mockResolvedValueOnce({ id: 'g1', createdAt: fresh })
      .mockResolvedValueOnce({ id: 'a1', createdAt: fresh, onboardingCompletedAt: fresh });
    expect(await claimGuestAthlete(token, 'user_1', NOW)).toBe('account_exists');
    expect(profile.update).not.toHaveBeenCalled();
    expect(deletion.eraseAthleteData).toHaveBeenCalledWith('g1');
  });

  it('takes the place of the empty profile the sign-in just provisioned', async () => {
    const { token } = await createGuestAthlete();
    profile.findUnique
      .mockResolvedValueOnce({ id: 'g1', createdAt: fresh })
      .mockResolvedValueOnce({ id: 'a1', createdAt: fresh, onboardingCompletedAt: null });
    expect(await claimGuestAthlete(token, 'user_1', NOW)).toBe('claimed');
    expect(profile.update).toHaveBeenNthCalledWith(1, {
      where: { id: 'a1' },
      data: { clerkUserId: 'guest_replaced_a1' },
    });
    expect(profile.update).toHaveBeenNthCalledWith(2, {
      where: { clerkUserId: await guestIdForToken(token) },
      data: { clerkUserId: 'user_1' },
    });
    expect(deletion.eraseAthleteData).not.toHaveBeenCalled();
  });

  it('reads a profile provisioned during the claim as an existing account', async () => {
    const { token } = await createGuestAthlete();
    profile.findUnique
      .mockResolvedValueOnce({ id: 'g1', createdAt: fresh })
      .mockResolvedValueOnce(null);
    profile.update.mockRejectedValueOnce(
      new PrismaClientKnownRequestError('Unique constraint failed', {
        code: 'P2002',
        clientVersion: 'test',
      }),
    );
    expect(await claimGuestAthlete(token, 'user_1', NOW)).toBe('account_exists');
    expect(deletion.eraseAthleteData).toHaveBeenCalledWith('g1');
  });

  it('refuses an unknown or expired guest', async () => {
    const { token } = await createGuestAthlete();
    profile.findUnique.mockResolvedValueOnce(null);
    expect(await claimGuestAthlete(token, 'user_1', NOW)).toBe('unknown_guest');
    profile.findUnique.mockResolvedValueOnce({ id: 'g1', createdAt: stale });
    expect(await claimGuestAthlete(token, 'user_1', NOW)).toBe('unknown_guest');
    expect(profile.update).not.toHaveBeenCalled();
  });

  it('erases the guests nobody claimed in time, and only guests', async () => {
    profile.findMany.mockResolvedValueOnce([{ id: 'g1' }, { id: 'g2' }]);
    expect(await purgeExpiredGuests(NOW)).toBe(2);
    expect(profile.findMany).toHaveBeenCalledWith({
      where: {
        clerkUserId: { startsWith: 'guest_' },
        createdAt: { lt: new Date(NOW.getTime() - GUEST_TTL_MS) },
      },
      select: { id: true },
    });
    expect(deletion.eraseAthleteData.mock.calls).toEqual([['g1'], ['g2']]);
  });

  it("ends a linked source's access before a guest's rows go", async () => {
    profile.findMany.mockResolvedValueOnce([{ id: 'g1' }]);
    await purgeExpiredGuests(NOW);
    expect(providers.revokeAllProviderAccess).toHaveBeenCalledWith('g1');
    expect(providers.endGarminRegistration).toHaveBeenCalledWith('g1');
    expect(providers.revokeAllProviderAccess.mock.invocationCallOrder[0]).toBeLessThan(
      deletion.eraseAthleteData.mock.invocationCallOrder[0],
    );
  });

  it('tells a provisional profile from an account', async () => {
    profile.findUnique.mockResolvedValueOnce({ clerkUserId: 'guest_abc' });
    expect(await isGuestAthlete('a1')).toBe(true);
    profile.findUnique.mockResolvedValueOnce({ clerkUserId: 'user_1' });
    expect(await isGuestAthlete('a2')).toBe(false);
    profile.findUnique.mockResolvedValueOnce(null);
    expect(await isGuestAthlete('a3')).toBe(false);
  });
});
