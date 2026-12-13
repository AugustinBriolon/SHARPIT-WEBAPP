import { NextResponse } from 'next/server';
import { auth } from '@clerk/nextjs/server';
import { z } from 'zod';
import { claimGuestAthlete } from '@sharpit/server/lib/auth/guest-athlete';
import { isGuestToken } from '@sharpit/server/lib/auth/guest-token';

const bodySchema = z.object({ guestToken: z.string().refine(isGuestToken) });

/**
 * Sign-up at the end of the first run (ADR-190): the Clerk user takes the guest's profile.
 * Reads the session itself — `getCurrentAthleteId` would provision an empty profile first,
 * and the claim would then find the account taken.
 */
export async function POST(request: Request) {
  const { userId } = await auth();
  if (!userId) {
    return NextResponse.json({ error: 'Invalid or expired token' }, { status: 401 });
  }
  const parsed = bodySchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: 'invalid_guest_token' }, { status: 400 });
  }
  try {
    const outcome = await claimGuestAthlete(parsed.data.guestToken, userId);
    if (outcome === 'claimed') {
      return NextResponse.json({ apiVersion: 1, claimed: true });
    }
    return NextResponse.json(
      { error: outcome },
      { status: outcome === 'unknown_guest' ? 404 : 409 },
    );
  } catch (error) {
    console.error('[onboarding/claim]', error);
    return NextResponse.json({ error: 'claim_failed' }, { status: 500 });
  }
}
