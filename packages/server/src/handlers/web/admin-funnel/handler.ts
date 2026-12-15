import { NextResponse } from 'next/server';
import type { AdminFunnel } from '@sharpit/app/lib/admin/product-funnel';
import { isCurrentUserAdmin } from '@sharpit/app/lib/auth/admin';
import { awaitRequest } from '@sharpit/app/lib/next/await-request';
import { acrossAthletes } from '@sharpit/db/athlete-scope';
import {
  FUNNEL_COHORT_DAYS,
  loadProductFunnel,
} from '@sharpit/server/lib/product-events/product-funnel';

/** The /admin sign-up funnel — 404 for anyone but an admin, like the athlete list. */
export async function GET() {
  await awaitRequest();
  if (!(await isCurrentUserAdmin())) {
    return NextResponse.json({ error: 'Introuvable' }, { status: 404 });
  }
  // The operator's view reads every athlete on purpose (athlete-scope guard).
  const funnel = await acrossAthletes('the /admin operator view', () => loadProductFunnel());
  return NextResponse.json({ ...funnel, cohortDays: FUNNEL_COHORT_DAYS } satisfies AdminFunnel);
}
