import { NextResponse } from 'next/server';
import { awaitRequest } from '@sharpit/app/lib/next/await-request';
import { isProAthlete } from '@sharpit/server/lib/access/is-pro-athlete';
import { getCurrentAthleteId } from '@sharpit/server/lib/auth/current-athlete';
import { readMealPhotoQuota } from '@sharpit/server/lib/nutrition/food-log/meal-photo-allowance';
import { rateLimitJsonResponse } from '@sharpit/server/lib/rate-limit';

/**
 * `GET /api/v1/food-log/photo-quota` — how many meal photos are left and, at the cap, when the
 * next one opens (ADR-216). Read before the camera opens, so a limit is never met after the
 * shot; reading it spends nothing.
 */
export async function GET() {
  // Outside try: the Cache Components prerender interrupt must not be swallowed.
  await awaitRequest();

  let athleteId: string;
  try {
    athleteId = await getCurrentAthleteId();
  } catch {
    return NextResponse.json({ error: 'Non authentifié' }, { status: 401 });
  }
  try {
    const tier = (await isProAthlete(athleteId)) ? 'pro' : 'free';
    const quota = await readMealPhotoQuota(athleteId, tier);
    if (quota) {
      return NextResponse.json(quota);
    }
    const { body, status } = rateLimitJsonResponse({
      ok: false,
      cause: 'unavailable',
      retryAfterSeconds: 60,
    });
    return NextResponse.json(body, { status });
  } catch (error) {
    console.error('[api/v1/food-log/photo-quota]', error);
    return NextResponse.json({ error: 'Impossible de lire tes photos restantes' }, { status: 500 });
  }
}
