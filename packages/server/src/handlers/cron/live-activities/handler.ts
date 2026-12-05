import { NextResponse } from 'next/server';
import { verifyCronSecret } from '@sharpit/server/lib/cron/verify-cron-secret';
import { isApnsConfigured } from '@sharpit/server/lib/push/apns';
import {
  sendLiveActivityEnds,
  sendLiveActivityStarts,
} from '@sharpit/server/lib/push/live-activity-push';

/**
 * Every quarter of an hour: starts « Séance du jour » and « Jour de course » (ADR-182), and ends
 * each « Séance du jour » whose session has started.
 */
export async function GET(request: Request) {
  if (!verifyCronSecret(request)) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }
  if (!isApnsConfigured()) {
    return NextResponse.json({ ok: true, skipped: true, reason: 'APNS_NOT_CONFIGURED' });
  }
  try {
    const starts = await sendLiveActivityStarts();
    return NextResponse.json({
      ok: true,
      ...starts,
      sessionDayEnded: await sendLiveActivityEnds(),
    });
  } catch (error) {
    console.error('[cron/live-activities]', error);
    return NextResponse.json({ error: 'Live activity starts failed' }, { status: 500 });
  }
}
