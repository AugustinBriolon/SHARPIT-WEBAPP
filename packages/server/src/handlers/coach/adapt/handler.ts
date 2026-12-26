import { addDays } from 'date-fns';
import { NextResponse } from 'next/server';
import { getCurrentAthleteId } from '@sharpit/server/lib/auth/current-athlete';
import { athleteTodayStart } from '@sharpit/server/lib/athlete-time-zone';
import { requirePro } from '@sharpit/server/lib/access/require-pro';
import {
  checkRateLimit,
  rateLimitJsonResponse,
  rateLimiters,
} from '@sharpit/server/lib/rate-limit';
import {
  ADJUSTMENT_DAYS,
  adjustWeek,
  type PlannedForAdjustment,
} from '@sharpit/server/lib/coach/plan/week-engine/adjust-week';
import { preparePlan } from '@sharpit/server/handlers/coach/plan/handler';
import type { EngineReading } from '@sharpit/server/lib/coach/plan/week-engine/engine-plan';
import {
  getActiveTrainingPlan,
  getGoals,
  getPlannedSessionsForCoach,
} from '@sharpit/server/lib/queries';
import {
  resolveDefaultPlanGoalId,
  selectableDatedGoalIds,
} from '@sharpit/app/lib/planned-session/plan-goal';
import {
  adaptPlanSchema,
  adaptRequestSchema,
  type AdaptAnswer,
  type AdaptPlan,
} from '@sharpit/app/lib/validators/coach';
import { sanitizeCoachCopy } from '@sharpit/app/lib/coach/sanitize-coach-copy';
import { evaluatePlan } from '@sharpit/server/lib/plan-gate/evaluate-plan';
import { offerSessions } from '@sharpit/server/lib/plan-gate/lighter-version';
import type { GateProposal, GateResult } from '@sharpit/app/lib/plan-gate/types';
import { computeTrainingDayId } from '@sharpit/core/training/training-day';
import { buildDecisionSnapshotContext } from '@sharpit/server/lib/decision-memory/build-snapshot-context';
import { createCoachingDecision } from '@sharpit/server/lib/decision-memory/repository';
import { dayKeyFromDate } from '@sharpit/app/lib/date/day-key';
import {
  COACH_PROGRESS_HEADERS,
  encodeCoachProgressEvent,
} from '@sharpit/app/lib/coach/chat/transcript/coach-progress-stream';

type AdaptChange = AdaptPlan['changes'][number];
type UpcomingSession = Awaited<ReturnType<typeof getPlannedSessionsForCoach>>[number];

function pickNullable<T>(changeVal: T | null | undefined, existingVal?: T | null): T | null {
  return changeVal ?? existingVal ?? null;
}

function optionalAdaptFields(change: AdaptChange) {
  return {
    intensity: change.intensity ?? null,
    durationMin: change.durationMin ?? null,
    load: change.load ?? null,
    title: change.title ?? null,
    strengthPrescription: change.strengthPrescription ?? null,
    endurancePrescription: change.endurancePrescription ?? null,
    rationale: change.reason ?? null,
  };
}

function gateProposalFromAdd(
  change: AdaptChange,
  defaultGoalId: string | null,
): GateProposal | null {
  if (!change.date || !change.type) {
    return null;
  }
  return {
    sessionId: change.sessionId,
    action: 'ADD',
    date: change.date,
    startTime: null,
    type: change.type,
    goalId: defaultGoalId,
    ...optionalAdaptFields(change),
  };
}

function gateProposalFromModify(
  change: AdaptChange,
  existing: UpcomingSession,
  defaultGoalId: string | null,
): GateProposal {
  return {
    sessionId: change.sessionId,
    action: 'MODIFY',
    date: change.date ?? dayKeyFromDate(existing.date),
    startTime: null,
    type: change.type ?? existing.type,
    intensity: pickNullable(change.intensity, existing.intensity),
    durationMin: pickNullable(change.durationMin, existing.durationMin),
    load: pickNullable(change.load, existing.load),
    title: pickNullable(change.title, existing.title),
    strengthPrescription: change.strengthPrescription ?? null,
    endurancePrescription: change.endurancePrescription ?? null,
    rationale: change.reason ?? null,
    goalId: existing.goalId ?? defaultGoalId,
  };
}

/** Merges a MODIFY's partial fields onto the current session so date/type-dependent
 * rules (weekly load, recovery spacing, ...) evaluate the resulting state, not a
 * half-empty proposal. ADD proposals use the change's own fields directly. */
function toGateProposal(
  change: AdaptChange,
  existing: UpcomingSession | null,
  defaultGoalId: string | null,
): GateProposal | null {
  if (change.action === 'ADD') {
    return gateProposalFromAdd(change, defaultGoalId);
  }
  if (!existing) {
    return null;
  }
  return gateProposalFromModify(change, existing, defaultGoalId);
}

const NOTHING_PLANNED: AdaptPayload = {
  summary:
    "Aucune séance planifiée sur la fenêtre : il n'y a rien à réadapter. Génère d'abord une semaine, puis reviens ici pour l'ajuster.",
  changes: [],
  gate: { sessions: [], planLevelFindings: [] },
};

/** The goal a session the adjustment adds is attached to: the active plan's, else a dated goal. */
export async function loadAdaptDefaultGoalId(athleteId: string): Promise<string | null> {
  const [activePlan, goals] = await Promise.all([
    getActiveTrainingPlan(athleteId),
    getGoals(athleteId),
  ]);
  return resolveDefaultPlanGoalId(activePlan?.goalId, selectableDatedGoalIds(goals));
}

type AdaptRequestParseResult =
  | { ok: true; days: number; focus: string | undefined; answers: AdaptAnswer[] }
  | { ok: false; response: NextResponse };

async function parseAdaptRequest(req: Request): Promise<AdaptRequestParseResult> {
  const body = await req.json().catch(() => ({}));
  const parsed = adaptRequestSchema.safeParse(body);
  if (!parsed.success) {
    return {
      ok: false,
      response: NextResponse.json({ error: 'Paramètres invalides.' }, { status: 400 }),
    };
  }
  const { days = 14, focus, answers = [] } = parsed.data;
  return { ok: true, days, focus: focus ?? undefined, answers };
}

function sanitizeOptionalCoachCopy(value: string | null | undefined): string | null {
  if (value === null || value === undefined) {
    return null;
  }
  return sanitizeCoachCopy(value);
}

/** Pro, then the rate limit. No model runs (ADR-210): no AI consent, no coach budget. */
async function adaptBlocked(athleteId: string): Promise<NextResponse | null> {
  const proBlocked = await requirePro(athleteId);
  if (proBlocked) {
    return proBlocked;
  }
  const rateLimit = await checkRateLimit(rateLimiters.coachAdapt, athleteId, { failClosed: true });
  if (rateLimit.ok) {
    return null;
  }
  const limited = rateLimitJsonResponse(rateLimit);
  return NextResponse.json(limited.body, { status: limited.status });
}

/** What the athlete said, answers included: the engine reads its words as a request's. */
function saidByAthlete(focus: string | undefined, answers: readonly AdaptAnswer[]): string | null {
  const said = [focus, ...answers.map(({ answer }) => answer)].filter(Boolean).join('. ');
  return said || null;
}

function pendingSessions(upcoming: UpcomingSession[]): PlannedForAdjustment[] {
  return upcoming
    .filter((session) => !session.completed)
    .map((session) => ({
      id: session.id,
      date: dayKeyFromDate(session.date),
      type: session.type,
      intensity: session.intensity,
      durationMin: session.durationMin,
      brick: Boolean(session.brickGroupId),
    }));
}

function resultResponse(value: AdaptPayload) {
  return new Response(encodeCoachProgressEvent<AdaptPayload, unknown>({ type: 'result', value }), {
    headers: COACH_PROGRESS_HEADERS,
  });
}

export async function POST(req: Request) {
  const startedAt = performance.now();
  try {
    const parsedRequest = await parseAdaptRequest(req);
    if (!parsedRequest.ok) {
      return parsedRequest.response;
    }
    const { focus, answers } = parsedRequest;
    const days = Math.min(parsedRequest.days, ADJUSTMENT_DAYS);
    const athleteId = await getCurrentAthleteId();
    const blocked = await adaptBlocked(athleteId);
    if (blocked) {
      return blocked;
    }
    const today = await athleteTodayStart(athleteId);

    const [upcoming, defaultGoalId] = await Promise.all([
      getPlannedSessionsForCoach(athleteId, { from: today, to: addDays(today, days) }),
      loadAdaptDefaultGoalId(athleteId),
    ]);
    if (upcoming.length === 0) {
      return resultResponse(NOTHING_PLANNED);
    }
    const prepared = await preparePlan(athleteId, {
      startDate: today,
      days,
      focus: saidByAthlete(focus, answers),
      goalId: defaultGoalId,
    });
    const adjustedAt = performance.now();
    const output = adjustWeek(prepared.engine.input, pendingSessions(upcoming));
    const adjustMs = performance.now() - adjustedAt;
    const finalizedAt = performance.now();
    const payload = await finalizeAdapt({
      athleteId,
      output,
      upcoming,
      defaultGoalId,
      reading: prepared.engine,
    });
    // One line per adjustment, as a generation logs (ADR-206): which read the athlete waited on.
    console.info('[coach/adapt] timing', {
      ...prepared.engine.timer.durations(),
      adjust: Math.round(adjustMs * 1000) / 1000,
      finalize: Math.round(performance.now() - finalizedAt),
      total: Math.round(performance.now() - startedAt),
      changes: payload.changes.length,
    });
    return resultResponse(payload);
  } catch (error) {
    console.error('[coach/adapt]', error);
    return NextResponse.json(
      { error: 'La réadaptation a échoué. Réessaie dans un instant.' },
      { status: 500 },
    );
  }
}

export type AdaptPayload = {
  summary: string;
  changes: (AdaptChange & { decisionId: string | null })[];
  gate: GateResult;
};

type FinalizeAdaptInput = {
  athleteId: string;
  output: unknown;
  upcoming: UpcomingSession[];
  defaultGoalId: string | null;
  /** The engine's reading of the athlete: the Gate judges the changes on it, read once. */
  reading: Pick<EngineReading, 'context' | 'snapshot'>;
};

/** Runs the Gate on the changes and records the coaching decisions. */
async function finalizeAdapt(input: FinalizeAdaptInput): Promise<AdaptPayload> {
  const { athleteId, output, upcoming, defaultGoalId, reading } = input;
  {
    const validated = adaptPlanSchema.safeParse(output);
    if (!validated.success) {
      console.error('[coach/adapt] validation', validated.error.flatten());
      throw new Error('Le coach a renvoyé une réponse invalide. Réessaie.');
    }

    const existingById = new Map(upcoming.map((s) => [s.id, s] as const));

    // REMOVE changes bypass the Gate entirely — there is no new session content to validate.
    // Pair each change with its proposal explicitly (toGateProposal can return null even for
    // a non-REMOVE change) so decisionIds always attach to the right change afterward.
    const gatedPairs = validated.data.changes
      .filter((c) => c.action !== 'REMOVE')
      .map((change) => ({
        change,
        proposal: toGateProposal(
          change,
          change.sessionId ? (existingById.get(change.sessionId) ?? null) : null,
          defaultGoalId,
        ),
      }))
      .filter(
        (pair): pair is { change: AdaptChange; proposal: GateProposal } => pair.proposal !== null,
      );
    const proposals = gatedPairs.map((pair) => pair.proposal);

    let gate: GateResult = { sessions: [], planLevelFindings: [] };
    const decisionIdByChange = new Map<AdaptChange, string>();
    const lighterByChange = new Map<AdaptChange, GateProposal>();
    const rejected = new Set<AdaptChange>();
    if (proposals.length > 0) {
      const { snapshot } = reading;
      // A session the changes take out no longer weighs on the week the Gate judges.
      const removed = new Set(
        validated.data.changes.flatMap((c) =>
          c.action === 'REMOVE' && c.sessionId ? [c.sessionId] : [],
        ),
      );
      const gateContext = {
        ...reading.context,
        existingSessions: reading.context.existingSessions.filter((s) => !removed.has(s.id)),
      };
      const firstGate = evaluatePlan(gateContext, proposals);

      const snapshotContext = buildDecisionSnapshotContext(snapshot);
      const recordDecision = (sessionResult: GateResult['sessions'][number]) =>
        createCoachingDecision(athleteId, {
          trainingDayId: computeTrainingDayId(new Date(`${sessionResult.proposal.date}T00:00:00`)),
          source: 'PLAN_ADAPTER',
          proposal: sessionResult.proposal,
          gateResult: sessionResult,
          snapshotContext,
          snapshotIdAtRecommendation: snapshot.snapshotId,
        }).then((decision) => decision.id);
      const decisionIds = await Promise.all(firstGate.sessions.map(recordDecision));
      gatedPairs.forEach((pair, i) => decisionIdByChange.set(pair.change, decisionIds[i]));

      // As for a generated week (ADR-132): a change the Gate rejects comes back as its lighter
      // version, with the rule's reason and a decision of its own, or is taken out when the Gate
      // has none to offer. Every rejection stays recorded.
      const { offered, gate: offeredGate } = offerSessions(gateContext, firstGate);
      const offeredIndexes = new Set(offered.map((session) => session.index));
      gatedPairs.forEach((pair, i) => {
        if (!offeredIndexes.has(i)) {
          rejected.add(pair.change);
        }
      });
      await Promise.all(
        offered.map(async ({ index, proposal, lightened }, position) => {
          if (lightened) {
            const { change } = gatedPairs[index];
            lighterByChange.set(change, proposal);
            decisionIdByChange.set(change, await recordDecision(offeredGate.sessions[position]));
          }
        }),
      );
      gate = offeredGate;
    }

    const changesWithDecisionId = validated.data.changes
      .filter((change) => !rejected.has(change))
      .map((change) => {
        const lighter = lighterByChange.get(change);
        const offeredChange = lighter
          ? {
              ...change,
              intensity: lighter.intensity,
              load: lighter.load,
              title: lighter.title,
              // The written session belonged to the change as it was asked.
              description: null,
              reason: lighter.rationale ?? change.reason,
            }
          : change;
        return {
          ...offeredChange,
          title: sanitizeOptionalCoachCopy(offeredChange.title),
          description: sanitizeOptionalCoachCopy(offeredChange.description),
          reason: sanitizeCoachCopy(offeredChange.reason),
          decisionId: decisionIdByChange.get(change) ?? null,
        };
      });

    return {
      summary: sanitizeCoachCopy(validated.data.summary),
      changes: changesWithDecisionId,
      gate,
    };
  }
}
