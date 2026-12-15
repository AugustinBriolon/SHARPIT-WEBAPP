import { NextResponse } from 'next/server';
import { isCurrentUserAdmin } from '@sharpit/app/lib/auth/admin';
import { awaitRequest } from '@sharpit/app/lib/next/await-request';
import { loadAiReferrals } from '@sharpit/server/lib/admin/queries';

/** The /admin count of visits sent by AI assistants — 404 for anyone but an admin. */
export async function GET() {
  await awaitRequest();
  if (!(await isCurrentUserAdmin())) {
    return NextResponse.json({ error: 'Introuvable' }, { status: 404 });
  }
  return NextResponse.json(await loadAiReferrals());
}
