import { randomBytes } from 'node:crypto';
import { prisma } from '@sharpit/db/client';
import { GUEST_ID_PREFIX, GUEST_TOKEN_PREFIX, guestIdForToken } from './guest-token';
import { isUniqueViolation } from '@sharpit/server/lib/prisma-errors';
import { recordProductEvent } from '@sharpit/server/lib/product-events/product-events';

/** A guest who never signs up is erased after this long (ADR-190). */
export const GUEST_TTL_MS = 48 * 60 * 60 * 1000;

/**
 * A profile another request of the same sign-in provisioned moments ago, never onboarded: it
 * holds nothing, so the guest's profile takes its place.
 */
export const FRESH_ACCOUNT_MS = 15 * 60 * 1000;

function isLive(createdAt: Date, now: Date): boolean {
  return now.getTime() - createdAt.getTime() < GUEST_TTL_MS;
}

/**
 * A guest may have linked a source: each provider hears the access is over while the tokens
 * still work, then the rows go. Neither call throws. Imported here: every route loads this file.
 */
async function eraseGuest(athleteId: string): Promise<void> {
  const [{ revokeAllProviderAccess }, { endGarminRegistration }, { eraseAthleteData }] =
    await Promise.all([
      import('@sharpit/server/lib/integrations/provider-revocation'),
      import('@sharpit/server/lib/integrations/garmin/garmin-sync'),
      import('@sharpit/server/lib/privacy/account-deletion'),
    ]);
  await revokeAllProviderAccess(athleteId);
  await endGarminRegistration(athleteId);
  await eraseAthleteData(athleteId);
}

/** A provisional profile and the only copy of its token. */
export async function createGuestAthlete(): Promise<{ token: string }> {
  const token = GUEST_TOKEN_PREFIX + randomBytes(32).toString('base64url');
  await prisma.athleteProfile.create({ data: { clerkUserId: await guestIdForToken(token) } });
  return { token };
}

/** The athlete a guest token stands for, while it lives. */
export async function findGuestAthleteId(token: string, now = new Date()): Promise<string | null> {
  const guest = await prisma.athleteProfile.findUnique({
    where: { clerkUserId: await guestIdForToken(token) },
    select: { id: true, createdAt: true, deletedAt: true },
  });
  return guest && !guest.deletedAt && isLive(guest.createdAt, now) ? guest.id : null;
}

export type GuestClaim = 'claimed' | 'account_exists' | 'unknown_guest';

/**
 * Sign-up: the guest's profile becomes the Clerk user's, with everything written on it — the
 * consents on record, the goal, the zones. An identity that already has a profile keeps it
 * untouched: the guest is erased and the app writes its answers to the account instead — but
 * for the empty profile the sign-in's own first requests provision, which steps aside.
 */
export async function claimGuestAthlete(
  token: string,
  userId: string,
  now = new Date(),
): Promise<GuestClaim> {
  const guestId = await guestIdForToken(token);
  const guest = await prisma.athleteProfile.findUnique({
    where: { clerkUserId: guestId },
    select: { id: true, createdAt: true },
  });
  if (!guest || !isLive(guest.createdAt, now)) {
    return 'unknown_guest';
  }
  const existing = await prisma.athleteProfile.findUnique({
    where: { clerkUserId: userId },
    select: { id: true, createdAt: true, onboardingCompletedAt: true },
  });
  if (existing) {
    const isFresh =
      !existing.onboardingCompletedAt &&
      now.getTime() - existing.createdAt.getTime() < FRESH_ACCOUNT_MS;
    if (!isFresh) {
      await eraseGuest(guest.id);
      return 'account_exists';
    }
    // Set aside under a guest id, not deleted: the purge erases it with the unclaimed guests.
    await prisma.athleteProfile.update({
      where: { id: existing.id },
      data: { clerkUserId: `${GUEST_ID_PREFIX}replaced_${existing.id}` },
    });
  }
  try {
    await prisma.athleteProfile.update({
      where: { clerkUserId: guestId },
      data: { clerkUserId: userId },
    });
  } catch (error) {
    // Another request of the same sign-in provisioned the profile in between.
    if (isUniqueViolation(error)) {
      await eraseGuest(guest.id);
      return 'account_exists';
    }
    throw error;
  }
  await recordProductEvent(guest.id, 'signed_up');
  return 'claimed';
}

/** Erases the guests nobody claimed. Run by `/api/cron/privacy-purge`. */
export async function purgeExpiredGuests(now = new Date()): Promise<number> {
  const expired = await prisma.athleteProfile.findMany({
    where: {
      clerkUserId: { startsWith: GUEST_ID_PREFIX },
      createdAt: { lt: new Date(now.getTime() - GUEST_TTL_MS) },
    },
    select: { id: true },
  });
  for (const guest of expired) {
    await eraseGuest(guest.id);
  }
  return expired.length;
}

/** True for a provisional profile: nothing the model writes on its own is spent on one. */
export async function isGuestAthlete(athleteId: string): Promise<boolean> {
  const profile = await prisma.athleteProfile.findUnique({
    where: { id: athleteId },
    select: { clerkUserId: true },
  });
  return profile?.clerkUserId.startsWith(GUEST_ID_PREFIX) ?? false;
}
