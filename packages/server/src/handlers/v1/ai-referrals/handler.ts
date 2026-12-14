import { prisma } from '@sharpit/db/client';
import { AI_REFERRAL_PATH, isAiReferralSource } from '@sharpit/app/lib/seo/ai-referrals';
import { callerAddress } from '@sharpit/server/lib/http/caller-address';
import { checkRateLimit, rateLimiters } from '@sharpit/server/lib/rate-limit';

const NO_CONTENT = () => new Response(null, { status: 204 });

async function readVisit(request: Request): Promise<{ source: string; path: string } | null> {
  try {
    // The beacon sends text/plain to stay a simple request (no preflight).
    const body: unknown = JSON.parse(await request.text());
    if (typeof body !== 'object' || body === null) {
      return null;
    }
    const { source, path } = body as Record<string, unknown>;
    return isAiReferralSource(source) && typeof path === 'string' && AI_REFERRAL_PATH.test(path)
      ? { source, path }
      : null;
  } catch {
    return null;
  }
}

function utcDay(now: Date): Date {
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
}

/**
 * Counts one sharpit.app visit that came from an AI assistant (ADR-195). Public: the beacon has no
 * account. It stores a count per day, assistant and page — nothing about the visitor. A refused or
 * malformed visit is dropped quietly: the page never waits on it.
 */
export async function POST(request: Request) {
  const visit = await readVisit(request);
  if (!visit) {
    return new Response(null, { status: 400 });
  }
  const limited = await checkRateLimit(rateLimiters.aiReferral, callerAddress(request), {
    failClosed: true,
  });
  if (!limited.ok) {
    return NO_CONTENT();
  }
  const day = utcDay(new Date());
  await prisma.aiReferralVisit.upsert({
    where: { day_source_path: { day, ...visit } },
    create: { day, ...visit, visits: 1 },
    update: { visits: { increment: 1 } },
  });
  return NO_CONTENT();
}
