/**
 * Morning recalibration service — ensure / accept / reject.
 * Presentation + Decision Memory only (Core frozen).
 */

import { isDeepStrictEqual } from 'node:util';
import { Prisma, type PlannedSession, type SessionIntensity } from '@prisma/client';
import type { GateProposal, GateSessionResult } from '@sharpit/app/lib/plan-gate/types';
import { buildDecisionSnapshotContext } from '@sharpit/server/lib/decision-memory/build-snapshot-context';
import {
  createCoachingDecision,
  expireDecision,
  findCoachingDecisionById,
  findMorningRecalibrationDecision,
  recordDecisionAction,
} from '@sharpit/server/lib/decision-memory/repository';
import type {
  BodySignal,
  DecisionSnapshotContext,
  MorningChangeRow,
  MorningLength,
  MorningSessionBefore,
  SessionShapes,
} from '@sharpit/app/lib/decision-memory/types';
import {
  adaptSession,
  lengthChoices,
  type AdaptedSession,
} from '@sharpit/server/lib/morning-recalibration/adapt-session';
import {
  evaluateMorningSessionRecalibration,
  type MorningRecalibrationProposal,
} from '@sharpit/server/lib/morning-recalibration/evaluate';
import { loadMorning, type Morning } from '@sharpit/server/lib/morning-recalibration/load-morning';
import { loadOffPlan } from '@sharpit/server/lib/morning-recalibration/load-off-plan';
import { offPlanChoice, type OffPlan } from '@sharpit/server/lib/morning-recalibration/off-plan';
import { buildGateContext } from '@sharpit/server/lib/plan-gate/build-context';
import { evaluatePlan } from '@sharpit/server/lib/plan-gate/evaluate-plan';
import { athleteThresholds } from '@sharpit/server/lib/planned-session/session-steps';
import { getOrBuildAthleteSnapshot } from '@sharpit/server/lib/athlete-state/snapshot-service';
import { hasMorningWellnessCheckin } from '@sharpit/server/lib/journal/wellness-checkin';
import { prisma } from '@sharpit/db/client';
import { withDayLock } from '@sharpit/server/lib/day-lock';
import { getAthleteProfile, updatePlannedSession } from '@sharpit/server/lib/queries';
import { dayKeyFromDate } from '@sharpit/app/lib/date/day-key';
import { nightEvidenceReady } from '@sharpit/app/lib/today/rich/morning-orientation';

export type MorningRecalibrationPresentation = {
  decisionId: string;
  sessionId: string;
  sessionType: string;
  direction: 'DOWN' | 'UP';
  changeSummary: string;
  why: string;
  status: 'PRESENTED' | 'ACCEPTED' | 'REJECTED' | 'MODIFIED' | 'EXPIRED';
  fromIntensity: string | null;
  toIntensity: string | null;
  fromDurationMin: number | null;
  toDurationMin: number | null;
  fromLoad: number | null;
  toLoad: number | null;
  fromDescription: string | null;
  toDescription: string | null;
  /** The session before and after, figure by figure. */
  changes: readonly MorningChangeRow[];
  /** What the body says, against the athlete's own range. */
  evidence: readonly BodySignal[];
  shapes?: SessionShapes;
  /** The lengths the athlete may choose (ADR-249); empty when there is no choice. */
  lengths?: readonly MorningLength[];
  /** The length advised, whatever was chosen. */
  advisedMin?: number | null;
};

export type EnsureMorningRecalibrationResult = {
  presentation: MorningRecalibrationPresentation | null;
  /** True when a new PRESENTED decision was written on this call. */
  created: boolean;
};

type MorningChange = NonNullable<DecisionSnapshotContext['morningRecalibration']>;

function toGateProposal(
  proposal: MorningRecalibrationProposal,
  session: {
    type: GateProposal['type'];
    date: Date;
    goalId?: string | null;
  },
): GateProposal {
  return {
    sessionId: proposal.sessionId,
    action: 'MODIFY',
    date: dayKeyFromDate(session.date),
    startTime: null,
    type: session.type,
    intensity: proposal.to.intensity,
    durationMin: proposal.to.durationMin,
    load: proposal.to.load,
    title: proposal.to.title,
    rationale: proposal.why,
    goalId: session.goalId ?? null,
  };
}

function toGateResult(proposal: GateProposal, direction: 'DOWN' | 'UP'): GateSessionResult {
  return {
    proposal,
    status: 'REQUIRES_CONFIRMATION',
    findings: [
      {
        ruleCode: direction === 'DOWN' ? 'MORNING_RECALIBRATION_DOWN' : 'MORNING_RECALIBRATION_UP',
        severity: 'REQUIRES_CONFIRMATION',
        rationale: proposal.rationale ?? 'Ajustement matin proposé',
        evidenceRefs: ['decision.overallVerdict', 'wellness.checkin', 'morning.bodySignals'],
      },
    ],
    requiredAssumptions: [],
    saferAlternative: null,
  };
}

type ToPresentationInput = {
  decisionId: string;
  sessionId: string;
  sessionType: string;
  mr: MorningChange;
  status: MorningRecalibrationPresentation['status'];
};

function toPresentation(input: ToPresentationInput): MorningRecalibrationPresentation {
  const { decisionId, sessionId, sessionType, mr, status } = input;
  return {
    decisionId,
    sessionId,
    sessionType,
    direction: mr.direction,
    changeSummary: mr.changeSummary,
    why: mr.why,
    status,
    fromIntensity: mr.fromIntensity,
    toIntensity: mr.toIntensity,
    fromDurationMin: mr.fromDurationMin,
    toDurationMin: mr.toDurationMin,
    fromLoad: mr.fromLoad,
    toLoad: mr.toLoad,
    fromDescription: mr.fromDescription ?? null,
    toDescription: mr.toDescription ?? null,
    changes: mr.changes ?? [],
    evidence: mr.evidence ?? [],
    shapes: mr.shapes,
    lengths: mr.lengths ?? [],
    advisedMin: mr.advisedMin ?? mr.toDurationMin,
  };
}

/** A proposal still waiting from before ADR-200 only relabels its session: it is read again. */
function isOutdatedProposal(mr: MorningChange): boolean {
  return mr.lever === undefined;
}

async function loadExistingSessionType(
  athleteId: string,
  sessionId: string,
): Promise<string | undefined> {
  const existingSession = await prisma.plannedSession.findFirst({
    where: { id: sessionId, athleteId },
    select: { type: true },
  });
  return existingSession?.type;
}

function isSettledMorningRecalibrationStatus(
  status: string,
): status is 'PRESENTED' | 'ACCEPTED' | 'REJECTED' {
  return status === 'PRESENTED' || status === 'ACCEPTED' || status === 'REJECTED';
}

async function resolveExistingPresentation(
  athleteId: string,
  existing: NonNullable<Awaited<ReturnType<typeof findMorningRecalibrationDecision>>>,
): Promise<EnsureMorningRecalibrationResult | null> {
  const mr = existing.snapshotContext.morningRecalibration;
  const { sessionId } = existing.proposal;
  if (!mr || !sessionId) {
    return { presentation: null, created: false };
  }

  // An expired proposal — replaced after the check-in, or stale — leaves room for a new one.
  if (existing.status === 'EXPIRED') {
    return null;
  }

  const sessionType = await loadExistingSessionType(athleteId, sessionId);
  if (existing.status === 'PRESENTED' && isOutdatedProposal(mr)) {
    await expireDecision(existing.id);
    return null;
  }

  if (!isSettledMorningRecalibrationStatus(existing.status)) {
    return { presentation: null, created: false };
  }

  return {
    presentation: toPresentation({
      decisionId: existing.id,
      sessionId,
      sessionType: sessionType ?? existing.proposal.type,
      mr,
      status: existing.status,
    }),
    created: false,
  };
}

/**
 * Read-only projection of today's morning recalibration proposal.
 * Never creates or expires decisions — safe for GET presentation routes.
 * Creation stays on ensureMorningRecalibration (refresh, wellness, POST).
 */
export async function getMorningRecalibrationPresentation(
  athleteId: string,
  trainingDayId: string,
): Promise<MorningRecalibrationPresentation | null> {
  const existing = await findMorningRecalibrationDecision(athleteId, trainingDayId);
  if (!existing) {
    return null;
  }

  const mr = existing.snapshotContext.morningRecalibration;
  const { sessionId } = existing.proposal;
  if (!mr || !sessionId) {
    return null;
  }

  const sessionType = await loadExistingSessionType(athleteId, sessionId);
  if (existing.status === 'PRESENTED' && isOutdatedProposal(mr)) {
    return null;
  }

  if (!isSettledMorningRecalibrationStatus(existing.status)) {
    return null;
  }

  return toPresentation({
    decisionId: existing.id,
    sessionId,
    sessionType: sessionType ?? existing.proposal.type,
    mr,
    status: existing.status,
  });
}

/** What a change makes of the session, as the decision keeps it. */
function sideOf(to: AdaptedSession) {
  return {
    changeSummary: to.summary,
    toIntensity: to.intensity,
    toDurationMin: to.durationMin,
    toLoad: to.load,
    fromDescription: to.fromDescription,
    toDescription: to.description,
    changes: to.changes,
    shapes: to.shapes,
  };
}

const beforeOf = (session: MorningSessionBefore): MorningSessionBefore => ({
  title: session.title,
  description: session.description,
  intensity: session.intensity,
  durationMin: session.durationMin,
  load: session.load,
  endurancePrescription: session.endurancePrescription ?? null,
  strengthPrescription: session.strengthPrescription ?? null,
});

function buildMorningRecalibrationSnapshotContext(
  snapshot: Awaited<ReturnType<typeof getOrBuildAthleteSnapshot>>,
  proposal: MorningRecalibrationProposal,
  session: PlannedSession,
  thresholds: Morning['thresholds'],
): DecisionSnapshotContext {
  const baseCtx = buildDecisionSnapshotContext(snapshot);
  const { from, to } = proposal;
  const lengths = lengthChoices(session, proposal.lever, thresholds).map(
    (choice): MorningLength => ({
      durationMin: choice.durationMin!,
      load: choice.load,
      summary: choice.summary,
      steps: choice.shapes?.to ?? [],
    }),
  );
  return {
    ...baseCtx,
    morningRecalibration: {
      direction: proposal.direction,
      lever: proposal.lever,
      ...sideOf(to),
      why: proposal.why,
      fromIntensity: from.intensity,
      fromDurationMin: from.durationMin,
      fromLoad: from.load,
      sessionType: session.type,
      evidence: proposal.evidence,
      before: beforeOf(session),
      ...(lengths.length > 0 ? { lengths, advisedMin: to.durationMin } : {}),
    },
  };
}

type MorningCandidate = { session: PlannedSession; proposal: MorningRecalibrationProposal };

/** Share of its load a proposal moves: what decides between two sessions on the same day. */
function loadMoved({ proposal: { from, to } }: MorningCandidate): number {
  return Math.abs((from.load ?? 0) - (to.load ?? 0));
}

/**
 * The change of the day, among every session left to do: one that protects comes before one that
 * adds, and the one that moves the most load wins.
 */
function chooseChange(
  morning: Morning,
  snapshot: Awaited<ReturnType<typeof getOrBuildAthleteSnapshot>>,
  offPlan: OffPlan | null,
): MorningCandidate | null {
  const candidates = morning.sessions.flatMap((session): MorningCandidate[] => {
    const proposal = evaluateMorningSessionRecalibration({
      session,
      decision: {
        overallVerdict: snapshot.decision?.overallVerdict ?? null,
        confidenceTier: snapshot.decision?.confidenceTier ?? null,
        fatigueTrainingCapacity: snapshot.fatigue?.trainingCapacity ?? null,
      },
      signals: morning.signals,
      thresholds: morning.thresholds,
      mayRaise: morning.mayRaise(session),
      offPlan,
    });
    return proposal ? [{ session, proposal }] : [];
  });
  const easing = candidates.filter(({ proposal }) => proposal.direction === 'DOWN');
  const [best] = (easing.length > 0 ? easing : candidates).sort(
    (a, b) => loadMoved(b) - loadMoved(a),
  );
  return best ?? null;
}

/** Work is only added when the plan's own rules take it: trips, status, zones to protect, load. */
async function gateAllows(
  athleteId: string,
  trainingDayId: string,
  proposal: GateProposal,
): Promise<boolean> {
  const { context } = await buildGateContext({
    athleteId,
    trainingDayId,
    proposals: [proposal],
    goalId: proposal.goalId,
  });
  return evaluatePlan(context, [proposal]).sessions.every(
    (session) => session.status !== 'REJECTED',
  );
}

async function createMorningRecalibrationDecision(
  athleteId: string,
  trainingDayId: string,
  morning: Morning,
  snapshot: Awaited<ReturnType<typeof getOrBuildAthleteSnapshot>>,
  known: { offPlan: OffPlan | null; replaced?: { id: string; status: string } | null },
): Promise<EnsureMorningRecalibrationResult | null> {
  const chosen = chooseChange(morning, snapshot, known.offPlan);
  if (!chosen) {
    return null;
  }
  const { session, proposal } = chosen;
  const gateProposal = toGateProposal(proposal, session);
  if (proposal.direction === 'UP' && !(await gateAllows(athleteId, trainingDayId, gateProposal))) {
    return null;
  }
  const snapshotContext = buildMorningRecalibrationSnapshotContext(
    snapshot,
    proposal,
    session,
    morning.thresholds,
  );
  // The older proposal leaves only once there is one to take its place.
  if (known.replaced?.status === 'PRESENTED') {
    await expireDecision(known.replaced.id);
  }

  const decision = await createCoachingDecision(athleteId, {
    trainingDayId,
    source: 'PLAN_ADAPTER',
    proposal: gateProposal,
    gateResult: toGateResult(gateProposal, proposal.direction),
    snapshotContext,
    snapshotIdAtRecommendation: null,
  });

  return {
    presentation: toPresentation({
      decisionId: decision.id,
      sessionId: proposal.sessionId,
      sessionType: session.type,
      mr: snapshotContext.morningRecalibration!,
      status: 'PRESENTED',
    }),
    created: true,
  };
}

/**
 * Idempotent: evaluate today's planned sessions and create a PRESENTED
 * decision when a meaningful adjustment exists and none is open/settled yet.
 * The night is enough: once sleep and recovery are read, a verdict that says « ease » comes
 * with its proposal; the check-in, when it arrives, refines it (refreshMorningRecalibrationAfterCheckIn).
 */
export async function ensureMorningRecalibration(
  athleteId: string,
  trainingDayId: string,
  options?: { athleteSnapshot?: Awaited<ReturnType<typeof getOrBuildAthleteSnapshot>> },
): Promise<EnsureMorningRecalibrationResult> {
  const existing = await findMorningRecalibrationDecision(athleteId, trainingDayId);
  if (existing) {
    const resolved = await resolveExistingPresentation(athleteId, existing);
    if (resolved) {
      return resolved;
    }
  }

  const snapshot =
    options?.athleteSnapshot ?? (await getOrBuildAthleteSnapshot(athleteId, trainingDayId));
  if (!nightEvidenceReady(snapshot)) {
    return { presentation: null, created: false };
  }
  const [morning, offPlan] = await Promise.all([
    loadMorning(athleteId, trainingDayId, snapshot.fatigue?.fatigueLevel ?? null),
    loadOffPlan(athleteId, trainingDayId),
  ]);
  if (!morning) {
    return { presentation: null, created: false };
  }
  const created = await createMorningRecalibrationDecision(
    athleteId,
    trainingDayId,
    morning,
    snapshot,
    { offPlan },
  );
  return created ?? { presentation: null, created: false };
}

/**
 * The check-in changes what the morning knows: a proposal still waiting for an answer is
 * replaced by one read with it. An answered one stays — the athlete already decided.
 */
export async function refreshMorningRecalibrationAfterCheckIn(
  athleteId: string,
  trainingDayId: string,
): Promise<EnsureMorningRecalibrationResult> {
  const existing = await findMorningRecalibrationDecision(athleteId, trainingDayId);
  if (existing?.status === 'PRESENTED') {
    await expireDecision(existing.id);
  }
  return ensureMorningRecalibration(athleteId, trainingDayId);
}

/**
 * The rest of the day read again after a run or a match beside the plan (ADR-227). A proposal
 * made before it did not know: whatever its answer, what was just done opens a new one — once
 * per activity, and only when it takes something off a session still to do.
 */
export async function reviseDayAfterOffPlan(
  athleteId: string,
  trainingDayId: string,
  options?: { athleteSnapshot?: Awaited<ReturnType<typeof getOrBuildAthleteSnapshot>> },
): Promise<EnsureMorningRecalibrationResult> {
  const none = { presentation: null, created: false };
  // One small question first: most openings of the app find nothing left to do.
  const open = await prisma.plannedSession.count({
    where: {
      athleteId,
      date: new Date(`${trainingDayId}T00:00:00Z`),
      completed: false,
      activityId: null,
    },
  });
  if (open === 0) {
    return none;
  }
  const offPlan = await loadOffPlan(athleteId, trainingDayId);
  if (!offPlan?.lastArrivedAt) {
    return none;
  }
  const existing = await findMorningRecalibrationDecision(athleteId, trainingDayId);
  if (existing && existing.createdAt >= offPlan.lastArrivedAt) {
    return none;
  }
  const snapshot =
    options?.athleteSnapshot ?? (await getOrBuildAthleteSnapshot(athleteId, trainingDayId));
  const morning = await loadMorning(
    athleteId,
    trainingDayId,
    snapshot.fatigue?.fatigueLevel ?? null,
  );
  if (!morning) {
    return none;
  }
  // Only what the off-plan effort changes: the body's own reading had its say this morning.
  const touched = morning.sessions.filter((session) => offPlanChoice(session, offPlan));
  if (touched.length === 0) {
    return none;
  }
  // The session and its details arrive as two pushes at once: one of them writes.
  return withDayLock(`revise:${athleteId}:${trainingDayId}`, async () => {
    const latest = await findMorningRecalibrationDecision(athleteId, trainingDayId);
    if (latest && latest.createdAt >= offPlan.lastArrivedAt!) {
      return none;
    }
    const created = await createMorningRecalibrationDecision(
      athleteId,
      trainingDayId,
      { ...morning, sessions: touched, mayRaise: () => false },
      snapshot,
      { offPlan, replaced: latest },
    );
    return created ?? none;
  });
}

/** Whether the morning check-in is done — the proposal card invites to it until then. */
export function isMorningCheckInDone(athleteId: string, trainingDayId: string): Promise<boolean> {
  return hasMorningWellnessCheckin(athleteId, trainingDayId);
}

export type MorningAnswer =
  | { action: 'accept'; /** Another length than the one advised. */ durationMin?: number }
  | { action: 'reject' }
  /** Takes the last answer back: the session is as planned, and the question is open again. */
  | { action: 'undo' };

export type MorningAnswerResult =
  /** `decisionId` is the one that now stands: another answer or a taking back speaks of it. */
  { ok: true; sessionId: string; decisionId: string } | { ok: false; error: string };

const refused = (error: string): MorningAnswerResult => ({ ok: false, error });
const CHANGED = 'La séance a changé depuis cette proposition';
const words = (value: string | null | undefined) => value?.trim() || null;

/** The accepted session is still what the proposal made of it, so nothing of the athlete's is lost. */
function isAsAccepted(session: PlannedSession, mr: MorningChange): boolean {
  return (
    session.durationMin === mr.toDurationMin &&
    session.intensity === mr.toIntensity &&
    words(session.description) === words(mr.toDescription)
  );
}

function putBack(athleteId: string, sessionId: string, before: MorningSessionBefore) {
  const steps = (value: unknown) => (value ? (value as Prisma.InputJsonValue) : Prisma.DbNull);
  return updatePlannedSession(athleteId, sessionId, {
    title: before.title,
    description: before.description,
    intensity: before.intensity as SessionIntensity | null,
    durationMin: before.durationMin,
    load: before.load,
    endurancePrescription: steps(before.endurancePrescription),
    strengthPrescription: steps(before.strengthPrescription),
  });
}

function writeAdapted(athleteId: string, sessionId: string, adapted: AdaptedSession) {
  return updatePlannedSession(athleteId, sessionId, {
    intensity: adapted.intensity,
    durationMin: adapted.durationMin,
    load: adapted.load,
    title: adapted.title,
    description: adapted.description,
    ...(adapted.strengthPrescription
      ? { strengthPrescription: adapted.strengthPrescription as Prisma.InputJsonValue }
      : {}),
    ...(adapted.endurancePrescription
      ? { endurancePrescription: adapted.endurancePrescription as Prisma.InputJsonValue }
      : {}),
  });
}

type StoredDecision = NonNullable<Awaited<ReturnType<typeof findCoachingDecisionById>>>;

/** A decision is never rewritten: another one takes its place, waiting for its own answer. */
async function replaceDecision(
  athleteId: string,
  old: StoredDecision,
  mr: MorningChange,
): Promise<string> {
  const { id } = await createCoachingDecision(athleteId, {
    trainingDayId: old.trainingDayId,
    source: old.source,
    proposal: {
      ...old.proposal,
      intensity: mr.toIntensity as GateProposal['intensity'],
      durationMin: mr.toDurationMin,
      load: mr.toLoad,
    },
    gateResult: old.gateResult,
    snapshotContext: { ...old.snapshotContext, morningRecalibration: mr },
    snapshotIdAtRecommendation: null,
  });
  await expireDecision(old.id, new Date(), 'The athlete answered again.');
  return id;
}

async function recordRefusal(athleteId: string, decisionId: string): Promise<void> {
  await recordDecisionAction(athleteId, {
    decisionId,
    actionType: 'REJECTED',
    source: 'PLAN_REVIEW_UI',
    rationale: 'Athlete declined morning recalibration',
  });
}

/** An answered or waiting proposal, and the session it speaks of as the plan had it. */
type Answerable = {
  athleteId: string;
  decision: StoredDecision;
  mr: MorningChange;
  sessionId: string;
  /** Null once the session is gone. */
  base: PlannedSession | null;
  thresholds: Morning['thresholds'];
};

/** The proposal's own change of the session as planned, or the one of another length. */
function adaptedTo(
  { base, mr, thresholds }: Answerable,
  minutes?: number | null,
): AdaptedSession | null {
  if (!base || !mr.lever) {
    return null;
  }
  const advised = adaptSession(base, mr.lever, thresholds);
  if (!minutes || minutes === advised?.durationMin) {
    return advised;
  }
  const choices = lengthChoices(base, mr.lever, thresholds);
  return choices.find((choice) => choice.durationMin === minutes) ?? null;
}

async function acceptChange(
  change: Answerable,
  durationMin: number | undefined,
): Promise<MorningAnswerResult> {
  const { athleteId, decision, mr, sessionId, base } = change;
  const isWaiting = decision.status === 'PRESENTED';
  const minutes = durationMin ?? (isWaiting ? null : mr.toDurationMin);
  if (decision.status === 'ACCEPTED' && minutes === mr.toDurationMin) {
    return { ok: true, sessionId, decisionId: decision.id };
  }
  const adapted = adaptedTo(change, minutes);
  if (!base || !adapted) {
    if (isWaiting && !durationMin) {
      await expireDecision(decision.id);
    }
    return refused(CHANGED);
  }
  const before = beforeOf(base);
  const stands =
    isWaiting && adapted.durationMin === mr.toDurationMin && isDeepStrictEqual(mr.before, before);
  const decisionId = stands
    ? decision.id
    : await replaceDecision(athleteId, decision, { ...mr, ...sideOf(adapted), before });
  await writeAdapted(athleteId, sessionId, adapted);
  await recordDecisionAction(athleteId, {
    decisionId,
    actionType: 'ACCEPTED',
    source: 'PLAN_REVIEW_UI',
    resultingPlannedSessionId: sessionId,
    rationale: mr.why,
  });
  return { ok: true, sessionId, decisionId };
}

/** The session is as planned again, the advice at its own length, waiting or refused. */
async function takeBack(change: Answerable, isRefused: boolean): Promise<MorningAnswerResult> {
  const { athleteId, decision, mr, sessionId, base } = change;
  const advised = adaptedTo(change);
  if (!base || !advised) {
    return refused(CHANGED);
  }
  if (decision.status === 'ACCEPTED') {
    await putBack(athleteId, sessionId, mr.before!);
  }
  const decisionId = await replaceDecision(athleteId, decision, {
    ...mr,
    ...sideOf(advised),
    before: beforeOf(base),
  });
  if (isRefused) {
    await recordRefusal(athleteId, decisionId);
  }
  return { ok: true, sessionId, decisionId };
}

/** The decision, when it can still be answered: waiting, or answered already. */
async function answerableDecision(athleteId: string, decisionId: string) {
  const decision = await findCoachingDecisionById(athleteId, decisionId);
  const mr = decision?.snapshotContext.morningRecalibration;
  if (!decision || !mr) {
    return refused('Proposition introuvable');
  }
  if (!isSettledMorningRecalibrationStatus(decision.status)) {
    return refused('Cette proposition n’est plus en attente');
  }
  const { sessionId } = decision.proposal;
  return sessionId ? { decision, mr, sessionId } : refused('Proposition invalide');
}

/**
 * The athlete's answer, given for the first time or again (ADR-249). An accepted change is always
 * worked out from the session as planned, so choosing another length never eases it twice.
 */
export async function answerMorningRecalibration(
  athleteId: string,
  decisionId: string,
  answer: MorningAnswer,
): Promise<MorningAnswerResult> {
  const found = await answerableDecision(athleteId, decisionId);
  if ('ok' in found) {
    return found;
  }
  const { decision, mr, sessionId } = found;
  // Nothing was written on the session yet: refusing it, or reopening it, leaves it alone.
  const isUntouched =
    (decision.status === 'PRESENTED' && answer.action !== 'accept') ||
    (decision.status === 'REJECTED' && answer.action === 'reject');
  if (isUntouched) {
    if (decision.status === 'PRESENTED' && answer.action === 'reject') {
      await recordRefusal(athleteId, decisionId);
    }
    return { ok: true, sessionId, decisionId };
  }

  const [session, profile] = await Promise.all([
    prisma.plannedSession.findFirst({ where: { id: sessionId, athleteId } }),
    getAthleteProfile(athleteId),
  ]);
  if (session?.completed || session?.activityId) {
    return refused('Cette séance est déjà faite');
  }
  const wasAccepted = decision.status === 'ACCEPTED';
  if (wasAccepted && (!session || !mr.before || !isAsAccepted(session, mr))) {
    return refused(CHANGED);
  }
  const change: Answerable = {
    athleteId,
    decision,
    mr,
    sessionId,
    // As it stands now, so an edit made since the proposal is not written over.
    base: session && wasAccepted ? ({ ...session, ...mr.before } as PlannedSession) : session,
    thresholds: athleteThresholds(profile),
  };
  return answer.action === 'accept'
    ? acceptChange(change, answer.durationMin)
    : takeBack(change, answer.action === 'reject');
}
