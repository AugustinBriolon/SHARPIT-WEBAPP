import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import {
  generatedSessionPayload,
  type GeneratedSessionInput,
} from '@sharpit/app/lib/planned-session/generated-session-payload';
import { chooseKeySessions } from '@sharpit/app/lib/planned-session/key-sessions';
import { claimFreeWeek, releaseFreeWeek } from '@sharpit/server/lib/access/free-week';
import { prisma } from '@sharpit/db/client';
import { parseStrengthPrescription } from '@sharpit/app/lib/planned-session/strength/strength-prescription';
import { findTravelSessionViolation } from '@sharpit/server/lib/travel-context/session-compatibility';
import { listRestrictionsOverlapping } from '@sharpit/server/lib/travel-context/service';
import { proRequiredBody, requirePro } from '@sharpit/server/lib/access/require-pro';
import { getCurrentAthleteId } from '@sharpit/server/lib/auth/current-athlete';
import { createPlannedSessionFromBody } from '@sharpit/server/handlers/planned-sessions/handler';
import { recordProductEvent } from '@sharpit/server/lib/product-events/product-events';
import {
  activityTypeSchema,
  createPlannedSessionSchema,
  sessionIntensitySchema,
} from '@sharpit/server/lib/validators/planned-session';

const generatedSessionSchema = z.object({
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  startTime: z.string().nullish(),
  type: activityTypeSchema,
  intensity: sessionIntensitySchema,
  title: z.string(),
  description: z.string().nullish(),
  strengthPrescription: z.unknown().nullish(),
  endurancePrescription: z.unknown().nullish(),
  routines: z.unknown().nullish(),
  durationMin: z.number(),
  load: z.number(),
  decisionId: z.string().nullish(),
  key: z.boolean().nullish(),
});

const insertBodySchema = z.object({
  goalId: z.string().nullish(),
  sessions: z.array(generatedSessionSchema).min(1).max(21),
});

/**
 * The key sessions as the proposal marked them; a client that did not send them back gets the
 * same rule applied here, so a week never lands without its key sessions.
 */
function keySessionsOf(sessions: z.infer<typeof generatedSessionSchema>[]): Set<number> {
  if (sessions.some((session) => session.key)) {
    return new Set(sessions.flatMap((session, index) => (session.key ? [index] : [])));
  }
  return chooseKeySessions(sessions);
}

export type GeneratedWeekBody = z.infer<typeof insertBodySchema>;

/**
 * The sessions a declared trip, constraint or injury now forbids (ADR-199): the week may have been
 * written before the athlete declared it, days before for the automatic one.
 */
async function forbiddenSessions(
  athleteId: string,
  sessions: GeneratedWeekBody['sessions'],
): Promise<Set<number>> {
  const days = sessions.map((session) => session.date).sort();
  const windows = await listRestrictionsOverlapping(
    prisma,
    athleteId,
    new Date(days[0]),
    new Date(days[days.length - 1]),
  );
  return new Set(
    sessions.flatMap((session, index) => {
      const sets = parseStrengthPrescription(session.strengthPrescription)?.sets;
      const violation = findTravelSessionViolation(windows, {
        date: session.date,
        type: session.type,
        strengthIntents: sets?.map((set) => set.intent ?? null),
      });
      return violation ? [index] : [];
    }),
  );
}

/**
 * Stores the legs of a generated brick as one brick (ADR-208). The brick is read on the recorded
 * decisions, not on what the client sent back: an app that knows nothing of bricks still gets
 * them. Best effort: a week whose bricks could not be linked is still a week added.
 */
async function linkBricks(
  athleteId: string,
  created: { id: string; decisionId: string | null }[],
): Promise<void> {
  const decisionIds = created.flatMap((entry) => (entry.decisionId ? [entry.decisionId] : []));
  if (decisionIds.length === 0) {
    return;
  }
  try {
    const decisions = await prisma.coachingDecision.findMany({
      where: { athleteId, id: { in: decisionIds } },
      select: { id: true, proposal: true },
    });
    const legs = new Map<string, string[]>();
    for (const entry of created) {
      const proposal = decisions.find((decision) => decision.id === entry.decisionId)?.proposal;
      const brick = (proposal as { brick?: unknown } | null)?.brick;
      if (typeof brick === 'string') {
        legs.set(brick, [...(legs.get(brick) ?? []), entry.id]);
      }
    }
    for (const ids of legs.values()) {
      if (ids.length < 2) {
        continue;
      }
      const brickGroupId = crypto.randomUUID();
      await prisma.$transaction(
        ids.map((id, brickOrder) =>
          prisma.plannedSession.update({
            where: { id, athleteId },
            data: { brickGroupId, brickOrder },
          }),
        ),
      );
    }
  } catch (error) {
    console.error('[coach/plan/insert] bricks', error);
  }
}

/**
 * Writes a generated week into the plan. Every session is validated before the first is
 * written, so a refused week leaves the plan untouched and a retry never duplicates what went in.
 * Shared by the athlete's « Ajouter » and the plan horizon's automatic week. A session a declared
 * period forbids refuses the athlete's week, for them to see it; the automatic one goes without it.
 */
export async function insertGeneratedWeek(
  athleteId: string,
  asked: GeneratedWeekBody,
  { skipsForbidden = false }: { skipsForbidden?: boolean } = {},
): Promise<{ ids: string[] } | { response: NextResponse }> {
  const forbidden = await forbiddenSessions(athleteId, asked.sessions);
  if (forbidden.size > 0 && !skipsForbidden) {
    return {
      response: NextResponse.json(
        {
          error: 'Une séance tombe sur une période où tu as déclaré ne pas pouvoir la faire.',
          indexes: [...forbidden],
        },
        { status: 422 },
      ),
    };
  }
  const body = {
    ...asked,
    sessions: asked.sessions.filter((_, index) => !forbidden.has(index)),
  };
  const goalId = body.goalId ?? null;
  const keys = keySessionsOf(body.sessions);
  const payloads = body.sessions.map((session, index) =>
    generatedSessionPayload(
      {
        ...session,
        startTime: session.startTime ?? null,
        description: session.description ?? '',
        decisionId: session.decisionId ?? null,
        key: keys.has(index),
      } as GeneratedSessionInput,
      goalId,
    ),
  );
  const invalid = payloads.findIndex(
    ({ decisionId: _decisionId, ...payload }) =>
      !createPlannedSessionSchema.safeParse(payload).success,
  );
  if (invalid !== -1) {
    return {
      response: NextResponse.json(
        { error: 'Séance générée invalide', index: invalid },
        { status: 400 },
      ),
    };
  }

  const ids: string[] = [];
  for (const payload of payloads) {
    const created = await createPlannedSessionFromBody(athleteId, payload);
    if ('response' in created) {
      return { response: created.response };
    }
    ids.push(created.session.id);
  }
  await linkBricks(
    athleteId,
    payloads.map((payload, index) => ({ id: ids[index], decisionId: payload.decisionId ?? null })),
  );
  await recordProductEvent(athleteId, 'plan_week_added', { sessions: ids.length });
  return { ids };
}

/** Parses a generated week as `/coach/plan/insert` receives it; null when it does not hold. */
export function parseGeneratedWeek(raw: unknown): GeneratedWeekBody | null {
  const parsed = insertBodySchema.safeParse(raw);
  return parsed.success ? parsed.data : null;
}

/**
 * Adds a week the coach generated to the plan — the native twin of the web generator's
 * « Ajouter », which maps each session through `generatedSessionPayload` before creating it.
 */
export async function POST(request: NextRequest) {
  try {
    const athleteId = await getCurrentAthleteId();
    const parsed = insertBodySchema.safeParse(await request.json().catch(() => null));
    if (!parsed.success) {
      return NextResponse.json(
        { error: 'Données invalides', details: parsed.error.flatten() },
        { status: 400 },
      );
    }
    // A Free athlete keeps one week every thirty days, the onboarding's included (ADR-193).
    const freeWeek = (await requirePro(athleteId)) ? await claimFreeWeek(athleteId) : null;
    if (freeWeek && !freeWeek.ok) {
      return NextResponse.json(proRequiredBody(freeWeek.nextAt), { status: 403 });
    }
    const inserted = await insertGeneratedWeek(athleteId, parsed.data);
    if ('response' in inserted) {
      if (freeWeek) {
        await releaseFreeWeek(athleteId, freeWeek.previous);
      }
      return inserted.response;
    }
    return NextResponse.json({ created: inserted.ids.length, ids: inserted.ids }, { status: 201 });
  } catch (error) {
    console.error('[coach/plan/insert]', error);
    return NextResponse.json({ error: "Impossible d'ajouter la semaine au plan" }, { status: 500 });
  }
}
