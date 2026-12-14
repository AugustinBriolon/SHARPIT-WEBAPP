import { NextResponse } from 'next/server';
import { createGuestAthlete } from '@sharpit/server/lib/auth/guest-athlete';
import { callerAddress } from '@sharpit/server/lib/http/caller-address';
import {
  checkRateLimit,
  rateLimiters,
  rateLimitJsonResponse,
} from '@sharpit/server/lib/rate-limit';

/**
 * Opens a guest athlete for the first run (ADR-190): no Bearer, so the only brakes are here —
 * a few a day per address, and a ceiling for everyone, since each guest may have one week
 * written by the coach. Both fail closed.
 */
export async function POST(request: Request) {
  const perAddress = await checkRateLimit(rateLimiters.guestCreate, callerAddress(request), {
    failClosed: true,
  });
  const limited = perAddress.ok
    ? await checkRateLimit(rateLimiters.guestCreateAll, 'all', { failClosed: true })
    : perAddress;
  if (!limited.ok) {
    const refusal = rateLimitJsonResponse(limited);
    return NextResponse.json({ error: 'guest_unavailable' }, { status: refusal.status });
  }
  try {
    const { token } = await createGuestAthlete();
    return NextResponse.json({ apiVersion: 1, guestToken: token }, { status: 201 });
  } catch (error) {
    console.error('[onboarding/guest]', error);
    return NextResponse.json({ error: 'guest_unavailable' }, { status: 500 });
  }
}
