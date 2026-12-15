import { NextResponse } from 'next/server';
import { acrossAthletes } from '@sharpit/db/athlete-scope';
import { isCurrentUserAdmin } from '@sharpit/app/lib/auth/admin';
import { awaitRequest } from '@sharpit/app/lib/next/await-request';
import { loadCostOverview } from '@sharpit/server/lib/admin/queries';

/** The /admin cost overview — 404 for anyone but an admin, like the athlete list. */
export async function GET() {
  await awaitRequest();
  if (!(await isCurrentUserAdmin())) {
    return NextResponse.json({ error: 'Introuvable' }, { status: 404 });
  }
  // The operator's view reads every athlete on purpose (athlete-scope guard).
  return NextResponse.json(await acrossAthletes('the /admin operator view', loadCostOverview));
}
