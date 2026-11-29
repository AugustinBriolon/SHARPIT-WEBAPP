import { NextResponse } from 'next/server';
import { prisma } from '@sharpit/db/client';
import { getCurrentAthleteId } from '@sharpit/server/lib/auth/current-athlete';
import { requirePro } from '@sharpit/server/lib/access/require-pro';
import { isCoachConfigured } from '@sharpit/server/lib/ai';
import { listCoachMemoryEntries } from '@sharpit/server/lib/coach-memory/core/service';
import { normalizeTrainingAvailability } from '@sharpit/server/lib/training-availability/parse';
import { suggestAvailability } from '@sharpit/server/lib/training-availability/suggest';

/**
 * The structured week read out of what the coach knows (ADR-152): the profile text and the
 * durable notes, merged over what is stored. Nothing is written — the page shows it to be
 * checked and saved. Pro: a model reads the text (ADR-097).
 */
export async function POST() {
  let athleteId: string;
  try {
    athleteId = await getCurrentAthleteId();
  } catch {
    return NextResponse.json({ code: 'UNAUTHORIZED' }, { status: 401 });
  }
  const refused = await requirePro(athleteId);
  if (refused) {
    return refused;
  }
  if (!isCoachConfigured()) {
    return NextResponse.json({ code: 'COACH_UNAVAILABLE' }, { status: 503 });
  }

  try {
    const [profile, memory] = await Promise.all([
      prisma.athleteProfile.findUnique({
        where: { id: athleteId },
        select: { trainingAvailability: true },
      }),
      listCoachMemoryEntries(prisma, athleteId),
    ]);
    const stored = normalizeTrainingAvailability(profile?.trainingAvailability ?? null);
    const notes = memory.entries
      .filter((entry) => entry.isActive && (entry.type === 'NOTE' || entry.type === 'PREFERENCE'))
      .map((entry) => [entry.label, entry.note].filter(Boolean).join(' : '))
      .filter(Boolean);
    if (!memory.profileContext.trim() && notes.length === 0) {
      return NextResponse.json({ apiVersion: 1, availability: stored, read: false });
    }
    const availability = await suggestAvailability(athleteId, stored, memory.profileContext, notes);
    return NextResponse.json({
      apiVersion: 1,
      availability: availability ?? stored,
      read: availability !== null,
    });
  } catch (error) {
    console.error('[api/v1/availability-suggestion]', { ok: false, hasError: Boolean(error) });
    return NextResponse.json({ code: 'INTERNAL_ERROR' }, { status: 500 });
  }
}
