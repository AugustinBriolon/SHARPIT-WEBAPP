import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { THRESHOLD_TEST_IDS } from '@sharpit/app/lib/threshold/threshold-tests';
import { getCurrentAthleteId } from '@sharpit/server/lib/auth/current-athlete';
import {
  ThresholdTestError,
  applyThresholdTestResult,
  loadThresholdTestStatus,
  scheduleThresholdTest,
} from '@sharpit/server/lib/threshold/threshold-test-service';

/**
 * The guided threshold tests (ADR-157): which sport is owed one, the tests planned, and the
 * results waiting to be applied (GET); a test put in the plan (POST). Free: the athlete's own
 * thresholds, not something the coach adds.
 */

const scheduleSchema = z.object({
  testId: z.enum(THRESHOLD_TEST_IDS),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  /** The planned session the test takes the place of (ADR-237). */
  replacesSessionId: z.string().min(1).max(64).optional(),
});

const applySchema = z
  .object({
    seconds400: z.number().positive().max(1800).optional(),
    seconds200: z.number().positive().max(900).optional(),
  })
  .default({});

function failed(error: unknown) {
  console.error('[api/v1/threshold-tests]', { ok: false, hasError: Boolean(error) });
  return NextResponse.json({ code: 'INTERNAL_ERROR' }, { status: 500 });
}

export async function GET() {
  try {
    const athleteId = await getCurrentAthleteId();
    return NextResponse.json({ apiVersion: 1, ...(await loadThresholdTestStatus(athleteId)) });
  } catch (error) {
    return failed(error);
  }
}

export async function POST(request: NextRequest) {
  const parsed = scheduleSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ code: 'INVALID_TEST' }, { status: 400 });
  }
  try {
    const athleteId = await getCurrentAthleteId();
    const { testId, date, replacesSessionId } = parsed.data;
    const session = await scheduleThresholdTest(athleteId, testId, date, replacesSessionId);
    return NextResponse.json({ apiVersion: 1, sessionId: session.id, date }, { status: 201 });
  } catch (error) {
    if (error instanceof ThresholdTestError) {
      return NextResponse.json({ code: error.code.toUpperCase() }, { status: 409 });
    }
    return failed(error);
  }
}

type ApplyContext = { params: Promise<{ sessionId: string }> };

/** Applies what a done test measured; a swim test sends its two times. */
export async function applyResult(request: NextRequest, context: ApplyContext) {
  const parsed = applySchema.safeParse(await request.json().catch(() => ({})));
  if (!parsed.success) {
    return NextResponse.json({ code: 'INVALID_TIMES' }, { status: 400 });
  }
  const { seconds400, seconds200 } = parsed.data;
  try {
    const { sessionId } = await context.params;
    const athleteId = await getCurrentAthleteId();
    const applied = await applyThresholdTestResult(
      athleteId,
      sessionId,
      seconds400 && seconds200 ? { seconds400, seconds200 } : undefined,
    );
    return NextResponse.json({ apiVersion: 1, applied });
  } catch (error) {
    if (error instanceof ThresholdTestError) {
      const status = error.code === 'not_found' ? 404 : 422;
      return NextResponse.json({ code: error.code.toUpperCase() }, { status });
    }
    return failed(error);
  }
}
