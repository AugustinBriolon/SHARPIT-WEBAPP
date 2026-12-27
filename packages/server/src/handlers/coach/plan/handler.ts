import { addDays, format, startOfDay } from 'date-fns';
import { NextResponse } from 'next/server';
import { isCoachConfigured } from '@sharpit/server/lib/ai';
import { athleteTodayStart } from '@sharpit/server/lib/athlete-time-zone';
import { getCurrentAthleteId } from '@sharpit/server/lib/auth/current-athlete';
import {
  RETRY_AFTER_HEADER,
  aiBudgetResponseBody,
  ensureFreeAiBudget,
  withAiBudgetWarningHeader,
} from '@sharpit/server/lib/access/ai-budget';
import { requirePro } from '@sharpit/server/lib/access/require-pro';
import { requireAiProcessingConsent } from '@sharpit/server/lib/privacy/consent-store';
import {
  checkRateLimit,
  rateLimitJsonResponse,
  rateLimiters,
} from '@sharpit/server/lib/rate-limit';
import {
  COACH_PROGRESS_HEADERS,
  encodeCoachProgressEvent,
  type CoachProgressEvent,
} from '@sharpit/app/lib/coach/chat/transcript/coach-progress-stream';
import {
  athleteThresholds,
  buildPlannedSessionSteps,
  type PlannedSessionBreakdown,
} from '@sharpit/server/lib/planned-session/session-steps';
import { coachPlanRequestSchema, type CoachPlan } from '@sharpit/app/lib/validators/coach';
import type { z } from 'zod';
import { chooseKeySessions } from '@sharpit/app/lib/planned-session/key-sessions';
import { evaluatePlan } from '@sharpit/server/lib/plan-gate/evaluate-plan';
import { offerSessions } from '@sharpit/server/lib/plan-gate/lighter-version';
import type { GateProposal } from '@sharpit/app/lib/plan-gate/types';
import { computeTrainingDayId } from '@sharpit/core/training/training-day';
import { buildDecisionSnapshotContext } from '@sharpit/server/lib/decision-memory/build-snapshot-context';
import { createCoachingDecision } from '@sharpit/server/lib/decision-memory/repository';
import { resolvePlanTargetUnderTravel } from '@sharpit/app/lib/travel-context/training-constraint';
import { sanitizeCoachCopy } from '@sharpit/app/lib/coach/sanitize-coach-copy';
import { generatedSessionPayload } from '@sharpit/app/lib/planned-session/generated-session-payload';
import { askedRestrictions } from '@sharpit/server/lib/coach/plan/asked-restrictions';
import {
  readAthleteForWeek,
  type EngineReading,
} from '@sharpit/server/lib/coach/plan/week-engine/engine-plan';
import { buildWeek, type EngineWeek } from '@sharpit/server/lib/coach/plan/week-engine/week-engine';
import type { PlanFact } from '@sharpit/server/lib/coach/plan/plan-jobs';
import { currentLocale } from '@sharpit/server/lib/locale/locale-context';
import { emptyWeekReason } from '@sharpit/server/lib/coach/plan/empty-week';
import {
  AthletePlanError,
  coachGenerationErrorDetails,
  planGenerationErrorMessage,
} from '@sharpit/server/lib/coach/plan/plan-generation-errors';

/**
 * A generated week: the athlete read once, the week built by the engine (ADR-201, ADR-202), then
 * dated, judged by the Gate and recorded. No model is called (ADR-203 removed its path).
 */

/** The limits on an athlete's own request: how often, and how much of the coach. */
async function withinPlanLimits(
  athleteId: string,
): Promise<{ ok: false; response: NextResponse } | { ok: true; budgetWarning: boolean }> {
  const rateLimit = await checkRateLimit(rateLimiters.coachPlan, athleteId, { failClosed: true });
  if (!rateLimit.ok) {
    const limited = rateLimitJsonResponse(rateLimit);
    return {
      ok: false,
      response: NextResponse.json(limited.body, { status: limited.status }),
    };
  }

  const budget = await ensureFreeAiBudget(athleteId);
  if (!budget.allowed) {
    return {
      ok: false,
      response: NextResponse.json(aiBudgetResponseBody(budget.retryAfterSeconds!, budget.isPro), {
        status: 402,
        headers: { [RETRY_AFTER_HEADER]: String(budget.retryAfterSeconds) },
      }),
    };
  }

  return { ok: true, budgetWarning: budget.warning };
}

export type PlanRequest = z.infer<typeof coachPlanRequestSchema>;

/** What a week is generated from. */
export type PreparedPlan = {
  start: Date;
  days: number;
  goalId: string | null;
  /** The engine's reading of the athlete. */
  engine: EngineReading;
  asked: ReturnType<typeof askedRestrictions>;
  budgetWarning: boolean;
  facts: PlanFact[];
};

/** Reads the athlete once, through the Gate, for the week asked. */
export async function preparePlan(
  athleteId: string,
  parsed: PlanRequest,
  budgetWarning = false,
): Promise<PreparedPlan> {
  const start = parsed.startDate
    ? startOfDay(parsed.startDate)
    : await athleteTodayStart(athleteId);
  const days = parsed.days ?? 7;
  const asked = askedRestrictions(parsed.focus ?? undefined, start, days);
  const reading = await readAthleteForWeek(athleteId, {
    start,
    days,
    asked,
    targetLoad: null,
    phase: parsed.planPhase,
    focus: parsed.focus,
    goalId: parsed.goalId,
    isLived: true,
  });
  const { targetLoad } = resolvePlanTargetUnderTravel({
    startDate: start,
    days,
    targetLoad: parsed.targetLoad,
    planFocus: parsed.planFocus,
    travels: (reading.context.restrictions ?? []).map((window) => ({
      ...window,
      startDate: new Date(window.startDate),
      endDate: new Date(window.endDate),
    })),
  });
  reading.input.targetLoad = targetLoad;
  return {
    start,
    days,
    goalId: parsed.goalId ?? null,
    engine: reading,
    asked,
    budgetWarning,
    facts:
      targetLoad === null
        ? reading.facts
        : [...reading.facts, { kind: 'target_load', value: Math.round(targetLoad) }],
  };
}

/**
 * A week SharpIt starts on its own (the plan horizon): no request, no rate limit, no coach
 * budget — the athlete did not ask, so it must not cost them a question.
 */
export function prepareScheduledPlan(
  athleteId: string,
  parsed: PlanRequest,
): Promise<PreparedPlan> {
  return preparePlan(athleteId, parsed);
}

/**
 * Everything checked before the coach is asked: configuration, the request, the AI consent,
 * Pro (or the onboarding preview, ADR-097), the rate limit and the AI budget. Shared by the
 * streamed route and the background job; nothing of the athlete's training is read here.
 */
export async function admitPlanRequest(
  req: Request,
): Promise<
  | { ok: false; response: NextResponse }
  | { ok: true; athleteId: string; plan: PlanRequest; budgetWarning: boolean }
> {
  if (!isCoachConfigured()) {
    return {
      ok: false,
      response: NextResponse.json(
        {
          error:
            'Coach IA non configuré. Ajoute une clé AI_GATEWAY_API_KEY dans le fichier .env (Vercel → AI Gateway → API Keys), puis redémarre le serveur.',
        },
        { status: 503 },
      ),
    };
  }

  const body = await req.json().catch(() => ({}));
  const parsed = coachPlanRequestSchema.safeParse(body);
  if (!parsed.success) {
    return {
      ok: false,
      response: NextResponse.json({ error: 'Paramètres invalides.' }, { status: 400 }),
    };
  }

  const athleteId = await getCurrentAthleteId();
  const aiBlocked = await requireAiProcessingConsent(athleteId);
  if (aiBlocked) {
    return { ok: false, response: aiBlocked };
  }
  const proBlocked = await requirePro(athleteId, {
    allowOnboardingPreview: true,
    allowFreeWeek: true,
  });
  if (proBlocked) {
    return { ok: false, response: proBlocked };
  }
  const limits = await withinPlanLimits(athleteId);
  if (!limits.ok) {
    return limits;
  }
  return { ok: true, athleteId, plan: parsed.data, budgetWarning: limits.budgetWarning };
}

/** Builds the week, then dates it, runs the Gate and records the decisions. */
export async function generatePlan(
  athleteId: string,
  prepared: PreparedPlan,
  progress: {
    onPartial: (value: unknown) => void;
    /** The week is written: it is now dated, checked by the Gate and recorded. */
    onWritten?: () => void;
  },
): Promise<PlanPayload> {
  const builtAt = performance.now();
  const week = buildWeek(prepared.engine.input);
  const engineMs = performance.now() - builtAt;
  progress.onPartial(week);
  progress.onWritten?.();
  const finalizedAt = performance.now();
  const plan = await finalizePlan(athleteId, week, prepared);
  // One line per generation: which read or step the athlete waited on (ADR-206).
  console.info('[coach/plan] timing', {
    ...prepared.engine.timer.durations(),
    engine: Math.round(engineMs * 1000) / 1000,
    finalize: Math.round(performance.now() - finalizedAt),
  });
  return plan;
}

export async function POST(req: Request) {
  const request = await admitPlanRequest(req);
  if (!request.ok) {
    return request.response;
  }
  const { athleteId } = request;
  const prepared = await preparePlan(athleteId, request.plan, request.budgetWarning);

  const encoder = new TextEncoder();
  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      let closed = false;
      const send = (event: CoachProgressEvent<PlanPayload, unknown>) => {
        if (closed) {
          return;
        }
        try {
          controller.enqueue(encoder.encode(encodeCoachProgressEvent(event)));
        } catch {
          // Athlete navigated away mid-generation — stop writing, let it unwind.
          closed = true;
        }
      };

      try {
        const value = await generatePlan(athleteId, prepared, {
          onPartial: (partial) => send({ type: 'partial', value: partial }),
        });
        send({ type: 'result', value });
      } catch (error) {
        const details = coachGenerationErrorDetails(error);
        console.error('[coach/plan]', error, details ? { zod: details } : undefined);
        send({ type: 'error', message: planGenerationErrorMessage(error) });
      } finally {
        closed = true;
        controller.close();
      }
    },
  });

  return new Response(stream, {
    headers: withAiBudgetWarningHeader(COACH_PROGRESS_HEADERS, prepared.budgetWarning),
  });
}

export type PlanPayload = {
  summary: string;
  startDate: string;
  sessions: (CoachPlan['sessions'][number] & {
    date: string;
    startTime: string | null;
    decisionId: string;
    breakdown: PlannedSessionBreakdown;
    key: boolean;
  })[];
  gate: ReturnType<typeof evaluatePlan>;
};

/** Dates the proposed sessions, runs the Gate and records the coaching decisions. */
async function finalizePlan(
  athleteId: string,
  week: EngineWeek,
  { start, goalId, engine }: PreparedPlan,
): Promise<PlanPayload> {
  // The stored shape has no brick field: the legs are found again by their day and sport.
  const brickOf = new Map(
    week.sessions.flatMap((s) =>
      s.brick ? [[s.dayOffset * 10 + (s.type === 'RUN' ? 1 : 0), s.brick] as const] : [],
    ),
  );
  // The engine's sessions in the stored shape: it writes the steps, the server the prose.
  const output: CoachPlan = {
    summary: week.summary,
    sessions: week.sessions.map((s) => ({ ...s, description: '', routines: null })),
  };
  const sessions = [...output.sessions]
    .sort((a, b) => a.dayOffset - b.dayOffset)
    .map((s) => ({
      ...s,
      date: format(addDays(start, s.dayOffset), 'yyyy-MM-dd'),
      startTime: s.startTime ?? null,
    }));

  const proposals: GateProposal[] = sessions.map((s) => ({
    sessionId: null,
    action: 'ADD',
    date: s.date,
    startTime: s.startTime,
    type: s.type,
    intensity: s.intensity,
    durationMin: s.durationMin,
    load: s.load,
    title: s.title,
    strengthPrescription: s.strengthPrescription ?? null,
    endurancePrescription: s.endurancePrescription ?? null,
    rationale: s.rationale ?? null,
    goalId: goalId ?? null,
    // Kept on the recorded decision: the insert reads it there to store the legs as one brick.
    brick: brickOf.get(s.dayOffset * 10 + (s.type === 'RUN' ? 1 : 0)) ?? null,
  }));

  // The reading the week was built on (ADR-202): the athlete is read once.
  const { context: gateContext, snapshot } = engine;
  const gate = evaluatePlan(gateContext, proposals);

  const snapshotContext = buildDecisionSnapshotContext(snapshot);
  const recordDecision = (sessionResult: (typeof gate.sessions)[number]) =>
    createCoachingDecision(athleteId, {
      trainingDayId: computeTrainingDayId(new Date(`${sessionResult.proposal.date}T00:00:00`)),
      source: 'PLAN_GENERATOR',
      proposal: sessionResult.proposal,
      gateResult: sessionResult,
      snapshotContext,
      snapshotIdAtRecommendation: snapshot.snapshotId,
    }).then((decision) => decision.id);
  const decisionIds = await Promise.all(gate.sessions.map(recordDecision));

  // The Gate is the last word before the athlete sees anything. A session it rejects is not
  // shown as written — it would be refused on « Ajouter » — but it does not vanish either: it
  // comes back as its lighter version with the rule's reason, or is taken out when the Gate
  // has none to offer. Every rejection stays recorded.
  const { offered, gate: keptGate } = offerSessions(gateContext, gate);
  // A lighter version is a proposal of its own: « Ajouter » refuses a rejected decision.
  const offeredDecisionIds = await Promise.all(
    offered.map(({ index, lightened }, position) =>
      lightened ? recordDecision(keptGate.sessions[position]) : decisionIds[index],
    ),
  );
  const offeredSessions = offered.map(({ index, proposal, lightened }) =>
    lightened
      ? {
          ...sessions[index],
          intensity: proposal.intensity ?? sessions[index].intensity,
          load: proposal.load ?? sessions[index].load,
          title: proposal.title ?? sessions[index].title,
          rationale: proposal.rationale ?? sessions[index].rationale,
          endurancePrescription: null,
        }
      : sessions[index],
  );

  // Resolved like a planned session's, so a proposal opens on the steps it would store.
  const { profile } = engine;
  const zones = gateContext.trainingZones ?? [];
  const thresholds = athleteThresholds(profile);
  const keySessions = chooseKeySessions(offeredSessions);
  const sessionsWithDecisionId = offeredSessions.map((s, position) => {
    // The coach's prescriptions in the stored shape: read as written, the steps builder knew
    // none of them and every proposal opened on one derived block.
    const stored = generatedSessionPayload({ ...s, decisionId: null }, goalId);
    return {
      ...s,
      key: keySessions.has(position),
      breakdown: buildPlannedSessionSteps(
        {
          ...s,
          endurancePrescription: stored.endurancePrescription,
          strengthPrescription: stored.strengthPrescription,
        },
        thresholds,
        { defaultPoolLengthM: profile?.defaultPoolLengthM, zones },
      ),
      title: sanitizeCoachCopy(s.title),
      // Written from the steps, not by the coach: the model spends no time on prose.
      description: stored.description,
      rationale: sanitizeCoachCopy(s.rationale),
      decisionId: offeredDecisionIds[position],
    };
  });
  if (sessionsWithDecisionId.length === 0) {
    throw new AthletePlanError(emptyWeekReason(gateContext, currentLocale()));
  }

  return {
    summary: sanitizeCoachCopy(output.summary),
    startDate: format(start, 'yyyy-MM-dd'),
    sessions: sessionsWithDecisionId,
    gate: keptGate,
  };
}
