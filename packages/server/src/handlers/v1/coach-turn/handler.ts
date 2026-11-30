import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@sharpit/db/client';
import { getCurrentAthleteId } from '@sharpit/server/lib/auth/current-athlete';
import { isTurnRunning, requestTurnStop } from '@sharpit/server/lib/coach/chat/coach-turn-registry';

/**
 * A coach answer being written in a conversation (ADR-156). GET says whether it still is: a
 * client that lost the stream waits for it to end, then reads the conversation. DELETE is the
 * athlete's Stop, now that a dropped connection no longer ends the answer.
 */

async function ownedConversationId(request: NextRequest): Promise<string | NextResponse> {
  const conversationId = new URL(request.url).searchParams.get('conversationId');
  if (!conversationId) {
    return NextResponse.json({ code: 'MISSING_CONVERSATION' }, { status: 400 });
  }
  const athleteId = await getCurrentAthleteId();
  const owned = await prisma.conversation.findFirst({
    where: { id: conversationId, athleteId },
    select: { id: true },
  });
  return owned ? owned.id : NextResponse.json({ code: 'NOT_FOUND' }, { status: 404 });
}

function failed(error: unknown) {
  console.error('[api/v1/coach/turn]', { ok: false, hasError: Boolean(error) });
  return NextResponse.json({ code: 'INTERNAL_ERROR' }, { status: 500 });
}

export async function GET(request: NextRequest) {
  try {
    const id = await ownedConversationId(request);
    if (id instanceof NextResponse) {
      return id;
    }
    return NextResponse.json({ apiVersion: 1, running: await isTurnRunning(id) });
  } catch (error) {
    return failed(error);
  }
}

export async function DELETE(request: NextRequest) {
  try {
    const id = await ownedConversationId(request);
    if (id instanceof NextResponse) {
      return id;
    }
    await requestTurnStop(id);
    return new NextResponse(null, { status: 204 });
  } catch (error) {
    return failed(error);
  }
}
