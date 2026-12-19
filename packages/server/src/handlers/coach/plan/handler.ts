import { loadMuscleFreshnessBlock } from '@sharpit/server/lib/strength/muscle-freshness-override';
import { addDays, format, startOfDay } from 'date-fns';
import { athleteText } from '@sharpit/server/lib/ai/athlete-text';
import { fr } from 'date-fns/locale';
import { NextResponse } from 'next/server';
import { formatJours } from '@sharpit/shared/french-plural';
import {
  COACH_REASONING_LEVEL,
  COACH_STRUCTURED_MODEL,
  isCoachConfigured,
} from '@sharpit/server/lib/ai';
import { getCurrentAthleteId } from '@sharpit/server/lib/auth/current-athlete';
import { recordAiUsage, type AiUsageFeature } from '@sharpit/server/lib/ai/usage';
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
  COACH_CONTEXT_SECTIONS,
  buildCoachContext,
  formatCoachContext,
  type CoachContext,
  type CoachContextSection,
} from '@sharpit/server/lib/coach/context/coach-context';
import { coldStartWeeklyLoad } from '@sharpit/app/lib/plan-gate/cold-start';
import { formatRaceFeasibilityForCoach } from '@sharpit/app/lib/goals/goal-feasibility';
import { withRaceProjection } from '@sharpit/server/lib/goals/race-projection';
import {
  COACH_PROGRESS_HEADERS,
  encodeCoachProgressEvent,
  type CoachProgressEvent,
} from '@sharpit/app/lib/coach/chat/transcript/coach-progress-stream';
import { runStructuredCoachStream } from '@sharpit/server/lib/coach/stream-structured-generation';
import { withCoachTrace } from '@sharpit/server/lib/ai/coach-trace';
import { buildBusySummary } from '@sharpit/server/lib/coach/plan/calendar-availability';
import { getAthleteProfile, getGoalById, getTrainingZoneNotes } from '@sharpit/server/lib/queries';
import {
  athleteThresholds,
  buildPlannedSessionSteps,
  type PlannedSessionBreakdown,
} from '@sharpit/server/lib/planned-session/session-steps';
import {
  coachPlanGenerationSchema,
  coachPlanRequestSchema,
  type CoachPlan,
} from '@sharpit/app/lib/validators/coach';
import type { z } from 'zod';
import { chooseKeySessions } from '@sharpit/app/lib/planned-session/key-sessions';
import { buildGateContext } from '@sharpit/server/lib/plan-gate/build-context';
import { evaluatePlan } from '@sharpit/server/lib/plan-gate/evaluate-plan';
import { offerSessions } from '@sharpit/server/lib/plan-gate/lighter-version';
import type { GateProposal } from '@sharpit/app/lib/plan-gate/types';
import { computeTrainingDayId } from '@sharpit/core/training/training-day';
import { buildDecisionSnapshotContext } from '@sharpit/server/lib/decision-memory/build-snapshot-context';
import { createCoachingDecision } from '@sharpit/server/lib/decision-memory/repository';
import {
  formatStrengthFrequencyRule,
  formatStrengthSessionRules,
} from '@sharpit/server/lib/planned-session/strength/strength-session-template';
import { buildCoachKnowledgeQuery } from '@sharpit/server/lib/coach/knowledge/build-query';
import { formatKnowledgeRagBlock } from '@sharpit/server/lib/coach/knowledge/format-knowledge-rag-block';
import {
  resolveCoachKnowledgeQuality,
  resolveCoachKnowledgeSituation,
} from '@sharpit/server/lib/coach/knowledge/knowledge-cues-from-context';
import { detectCoachPlaybookSituation } from '@sharpit/server/lib/coach/playbooks/detect-playbook-situation';
import { retrieveCoachKnowledgeWithCorrection } from '@sharpit/server/lib/coach/knowledge/retrieve-coach-knowledge';
import { loadStrengthHistoryBlock } from '@sharpit/server/lib/strength/exercise-history';
import { loadLearningMemoryBlock } from '@sharpit/server/lib/coach/memory/load-learning-memory-block';
import { loadFtpConfidenceBlock } from '@sharpit/server/lib/threshold/ftp-confidence';
import { loadExecutionDigestBlock } from '@sharpit/server/lib/training/execution-digest-block';
import {
  deriveWeekQuality,
  weekQualityLabelFr,
} from '@sharpit/app/lib/training/periodization/week-quality';
import { stepRaceConstraintLines } from '@sharpit/app/lib/training/periodization/periodization';
import { resolvePlanTargetUnderTravel } from '@sharpit/app/lib/travel-context/training-constraint';
import {
  COACH_COPY_STYLE_RULE,
  sanitizeCoachCopy,
} from '@sharpit/app/lib/coach/sanitize-coach-copy';
import { generatedSessionPayload } from '@sharpit/app/lib/planned-session/generated-session-payload';
import { prisma } from '@sharpit/db/client';
import { getActivityStatusStoreDb } from '@sharpit/server/lib/health/activity-status-service';
import { askedRestrictions } from '@sharpit/server/lib/coach/plan/asked-restrictions';
import {
  readAthleteForWeek,
  usesWeekEngine,
  type EngineReading,
} from '@sharpit/server/lib/coach/plan/week-engine/engine-plan';
import { buildWeek } from '@sharpit/server/lib/coach/plan/week-engine/week-engine';
import { formatDayFrame } from '@sharpit/server/lib/coach/plan/day-frame';
import type { PlanFact } from '@sharpit/server/lib/coach/plan/plan-jobs';
import { normalizeCoachPlanGeneration } from '@sharpit/server/lib/coach/plan/normalize-plan-generation';
import {
  coachGenerationErrorDetails,
  planGenerationErrorMessage,
} from '@sharpit/server/lib/coach/plan/plan-generation-errors';

// Kept deliberately short. A 10 872-char version of this prompt made the model
// abandon the output schema entirely — inventing field names and enum values —
// while the same schema and context with a brief prompt produced 8 valid
// sessions. Domain rules stay; prose padding does not.
const SYSTEM_PROMPT = `Tu es un entraîneur d'élite en endurance (triathlon, course, vélo, natation). Tu proposes des séances précises et sûres à partir des données réelles fournies. Jamais de plan générique. Réponds en français.

Règles :
- Périodise vers la course principale (base → spécifique → affûtage) selon les semaines restantes.
- Module selon TSB et récupération : fatigué (TSB très négatif, readiness basse) → récup/endurance ; frais → séances clés.
- Le « Cadre jour par jour » prime sur tout le reste : aucun sport interdit un jour donné, aucune séance un jour fermé. Une charge cible ou un équilibre entre sports ne le contourne jamais.
- Respecte les jours d'entraînement habituels ; repos ailleurs. Ne duplique pas ce qui est déjà planifié.
- Un jour de repos n'est pas une séance : n'en crée aucune ce jour-là (jamais de « Repos » ni de séance de quelques minutes).
- 80/20 : majorité d'endurance, 2-3 séances qualité/semaine max, surcharge progressive.
- Athlète musculation seule (aucun sport d'endurance dans les sports pratiqués) : le programme est fait de séances STRENGTH (et de mobilité si pratiquée), réparties par groupes musculaires avec récupération entre deux séances sur les mêmes muscles et surcharge progressive en volume puis en charge ; ignore 80/20, TSB et cibles FC/allure/puissance.
- Cibles concrètes depuis les seuils (FC via LTHR/FC max, puissance via FTP, allure via allure seuil). Seuil manquant → RPE/zones, et signale-le.
- TSS réaliste par séance. Aucun texte de description : le déroulé structuré suffit.
- Exploite la conformité prévu/réalisé et le ressenti (RPE, feeling).

Sécurité (impératif) :
- Respecte ABSOLUMENT la condition physique déclarée : n'aggrave jamais une zone sensible, baisse l'intensité, cible renfo/mobilité. Réduis la charge dès que la récupération signale une fatigue excessive.
${formatStrengthFrequencyRule()}
- Information manquante → hypothèse CONSERVATRICE. N'invente jamais de données.

${formatStrengthSessionRules()}

${COACH_COPY_STYLE_RULE}

Sortie : le schéma fait autorité pour les noms de champs, les types et les valeurs d'énumération — jamais ce texte. N'ajoute aucun champ hors schéma. Séance STRENGTH : strengthPrescription obligatoire (noms français, blocs et volume ci-dessus) ; RUN/BIKE/SWIM : null. routines : null par défaut, l'app dose l'échauffement articulaire selon l'intensité et cible les étirements sur les zones sensibles ; écris-les seulement si la séance l'exige (côtes, zone sensible, course), 3 à 6 mouvements chacun. Séance RUN, BIKE ou SWIM, même continue : endurancePrescription obligatoire (échauffement, corps, retour au calme) ; avant un travail TEMPO, SEUIL, VMA ou course, échauffement d'au moins 15 min en une seule étape, l'app y ajoute les lignes droites — étapes et groupes répétés avec leur intensité, jamais d'allure ni de watts, l'app les dérive des seuils. Textes courts : titre, une phrase de justification.`;

/**
 * What a week is written from. Today's weather and today's plate say nothing of the days ahead,
 * and the day's verdict only binds a week that starts today: left in, they steer every session.
 */
export function planContextSections(start: Date, now: Date): ReadonlySet<CoachContextSection> {
  const todayOnly = new Set<CoachContextSection>(['environment', 'nutrition']);
  if (startOfDay(start) > startOfDay(now)) {
    todayOnly.add('decision');
  }
  return new Set(COACH_CONTEXT_SECTIONS.filter((section) => !todayOnly.has(section)));
}

/** The target against the race projection, so an unreachable time is said and not planned for. */
async function buildFeasibilityBlock(
  athleteId: string,
  goal: Awaited<ReturnType<typeof getGoalById>>,
): Promise<string> {
  if (!goal || goal.kind !== 'RACE') {
    return '';
  }
  const [{ projection }] = await withRaceProjection(athleteId, [goal]);
  const lines = projection ? formatRaceFeasibilityForCoach(projection) : [];
  return lines.length ? `\n${lines.join('\n')}` : '';
}

function buildGoalBlock(goal: NonNullable<Awaited<ReturnType<typeof getGoalById>>>, start: Date) {
  const daysToGo = goal.targetDate
    ? Math.round((startOfDay(goal.targetDate).getTime() - start.getTime()) / 86400_000)
    : null;
  const bits = [
    `Objectif ciblé : ${goal.title}`,
    goal.location ? `lieu ${goal.location}` : null,
    goal.targetDate ? `date ${format(goal.targetDate, 'd MMMM yyyy', { locale: fr })}` : null,
    daysToGo !== null ? `dans ${daysToGo} jours (~${Math.round(daysToGo / 7)} semaines)` : null,
  ]
    .filter(Boolean)
    .join(' · ');
  return `\n\n## Objectif prioritaire pour ce bloc
${bits}
Périodise IMPÉRATIVEMENT ce bloc en fonction de cette échéance (base → spécifique → affûtage selon les semaines restantes). Oriente le contenu des séances vers les exigences de cet objectif.`;
}

/** ADR-084: B/C races touching the generated days are hard constraints, not context. */
function buildStepRaceBlock(races: CoachContext['races'], start: Date, days: number) {
  const stepRaces = races.flatMap((r) =>
    r.priority === 'B' || r.priority === 'C'
      ? [{ title: r.title, date: new Date(r.date), priority: r.priority }]
      : [],
  );
  const lines = stepRaceConstraintLines(stepRaces, start, days);
  return lines.length
    ? `\n\n## Courses intermédiaires (contraintes impératives)\n${lines.join('\n')}`
    : '';
}

function buildMacroBlock(input: {
  effectiveTargetLoad: number | null;
  planPhase: string | undefined;
  effectivePlanFocus: string | null;
}) {
  const { effectiveTargetLoad, planPhase, effectivePlanFocus } = input;
  if (effectiveTargetLoad === null && !planPhase && !effectivePlanFocus) {
    return '';
  }
  const quality = deriveWeekQuality({
    focus: effectivePlanFocus,
    planPhase: planPhase ?? null,
  });
  const bits = [
    planPhase ? `Phase du macro-plan : ${athleteText(planPhase)}` : null,
    `Qualité de la semaine : ${weekQualityLabelFr(quality)} (${quality})`,
    effectiveTargetLoad !== null
      ? `Charge hebdomadaire cible : ${effectiveTargetLoad} TSS (répartis sur les séances du bloc)`
      : null,
    effectivePlanFocus ? `Focus de la semaine : ${athleteText(effectivePlanFocus)}` : null,
  ].filter(Boolean);
  return `\n\n## Macro-plan de la semaine
${bits.join('\n')}
Une qualité primaire par semaine (voir référentiel qualités Sharpit). Calibre le volume et l'intensité des séances pour approcher cette charge cible sans la dépasser de plus de 10 %.`;
}

function buildAgendaBlock(busySummary: string | null) {
  if (busySummary) {
    return `\n\n## Agenda de l'athlète (créneaux occupés à éviter)
Place chaque séance à une heure LIBRE ('startTime' au format HH:mm), entre 06:00 et 21:00, jamais la nuit. Ne surcharge pas un jour déjà très occupé : si une journée est pleine, allège ou déplace la séance. Vérifie que la durée de la séance tient dans un créneau libre.
${busySummary}`;
  }
  return `\n\n## Agenda
Aucun agenda connecté : propose des heures réalistes ('startTime' entre 06:00 et 21:00) ou laisse 'startTime' à null.`;
}

function buildPlanPrompt(input: {
  days: number;
  start: Date;
  focus: string | undefined;
  contextText: string;
  thresholdBlock: string;
  memoryBlock: string;
  knowledgeBlock: string;
  goalBlock: string;
  macroBlock: string;
  agendaBlock: string;
  dayFrame: string;
}) {
  const {
    days,
    start,
    focus,
    contextText,
    thresholdBlock,
    memoryBlock,
    knowledgeBlock,
    goalBlock,
    macroBlock,
    agendaBlock,
    dayFrame,
  } = input;
  return `Génère un plan d'entraînement couvrant ${formatJours(days)} à partir du ${format(
    start,
    'EEEE d MMMM yyyy',
    { locale: fr },
  )} (dayOffset 0 = ce jour-là, dayOffset 1 = lendemain, etc.).

${focus ? `Demande spécifique de l'athlète : ${athleteText(focus)}\n\n` : ''}Données de l'athlète :

${contextText}${thresholdBlock}${memoryBlock}${knowledgeBlock}${goalBlock}${macroBlock}${agendaBlock}${dayFrame}`;
}

async function buildPlanGenerationContext(
  athleteId: string,
  parsed: z.infer<typeof coachPlanRequestSchema>,
  start: Date,
) {
  const { days = 7, focus, goalId, targetLoad, planPhase, planFocus } = parsed;
  const [ctx, busySummary, goal, activityStatus] = await Promise.all([
    buildCoachContext(athleteId, start, { includeScenario: true }),
    buildBusySummary(athleteId, start, days),
    goalId ? getGoalById(athleteId, goalId) : Promise.resolve(null),
    getActivityStatusStoreDb(prisma, athleteId),
  ]);

  const travelWindows = (ctx.travel ?? []).map((t: CoachContext['travel'][number]) => ({
    startDate: new Date(`${t.startDate}T00:00:00`),
    endDate: new Date(`${t.endDate}T00:00:00`),
    label: t.label,
    trainingConstraint: t.trainingConstraint,
    allowedDisciplines: t.allowedDisciplines ?? [],
  }));
  // No macro-plan and no history: the wanted sessions bound the week, or nothing does.
  const coldStart = ctx.fitness === null && ctx.load.weeklyLoad === 0;
  const travelResolved = resolvePlanTargetUnderTravel({
    startDate: start,
    days,
    targetLoad:
      targetLoad ??
      (coldStart ? coldStartWeeklyLoad(ctx.trainingAvailability.targetSessionsPerWeek) : undefined),
    planFocus,
    travels: travelWindows,
  });

  return {
    ctx,
    busySummary,
    goal,
    activityStatus,
    days,
    focus,
    goalId,
    travelResolved,
    planPhase,
  };
}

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

/** What the coach has just read, for the athlete to see: only what is there, never a script. */
export function planFacts(input: {
  ctx: Pick<CoachContext, 'load' | 'health' | 'trainingZones'>;
  busySummary: string | null;
  goal: { title: string; targetDate: Date | null } | null;
  travel: { label: string }[];
  targetLoad: number | null;
  start: Date;
}): PlanFact[] {
  const { ctx, goal } = input;
  const facts: PlanFact[] = [];
  if (ctx.load.weeklyLoad > 0) {
    facts.push({ kind: 'load', value: Math.round(ctx.load.weeklyLoad) });
  }
  if (ctx.health.readinessToday !== null) {
    facts.push({ kind: 'recovery', value: Math.round(ctx.health.readinessToday) });
  }
  const busyDays = input.busySummary?.split('\n').filter((line) => line.includes(' : occupé '));
  if (busyDays?.length) {
    facts.push({ kind: 'busy_days', value: busyDays.length });
  }
  for (const zone of ctx.trainingZones.filter((zone) => !zone.resolvedAt && zone.affectsTraining)) {
    facts.push({ kind: 'zone', label: zone.title });
  }
  for (const trip of input.travel) {
    facts.push({ kind: 'travel', label: trip.label });
  }
  if (goal) {
    const days = goal.targetDate
      ? Math.round((startOfDay(goal.targetDate).getTime() - input.start.getTime()) / 86400_000)
      : undefined;
    facts.push({ kind: 'goal', label: goal.title, value: days });
  }
  if (input.targetLoad !== null) {
    facts.push({ kind: 'target_load', value: Math.round(input.targetLoad) });
  }
  return facts;
}

/** The model's prompt: everything the week is written from, as text. Unused by the engine. */
async function buildModelPrompt(input: {
  ctx: CoachContext;
  busySummary: string | null;
  goal: Awaited<ReturnType<typeof getGoalById>>;
  activityStatus: Awaited<ReturnType<typeof getActivityStatusStoreDb>>;
  days: number;
  focus: string | null | undefined;
  travelResolved: ReturnType<typeof resolvePlanTargetUnderTravel>;
  planPhase: string | null | undefined;
  start: Date;
  athleteId: string;
  asked: ReturnType<typeof askedRestrictions>;
}): Promise<string> {
  const {
    ctx,
    busySummary,
    goal,
    activityStatus,
    days,
    focus,
    travelResolved,
    planPhase,
    start,
    athleteId,
    asked,
  } = input;
  const goalBlock =
    (goal ? buildGoalBlock(goal, start) : '') +
    (await buildFeasibilityBlock(athleteId, goal)) +
    buildStepRaceBlock(ctx.races ?? [], start, days) +
    (await loadStrengthHistoryBlock(athleteId)) +
    // Tired muscles, the athlete's word included (ADR-158): no heavy strength on them for 48 h.
    (await loadMuscleFreshnessBlock(athleteId, new Date()));
  const macroBlock = buildMacroBlock({
    effectiveTargetLoad: travelResolved.targetLoad,
    planPhase: planPhase ?? undefined,
    effectivePlanFocus: travelResolved.planFocus,
  });
  const agendaBlock = buildAgendaBlock(busySummary);
  const knowledgeCues = {
    focus,
    sports: ctx.practicedSports,
    verdict: ctx.decision?.verdict ?? null,
    limitingFactor: ctx.decision?.limitingFactorDomain ?? null,
    planPhase: planPhase ?? null,
    quality: resolveCoachKnowledgeQuality({
      focus: travelResolved.planFocus ?? focus,
      planPhase: planPhase ?? null,
    }),
    situation:
      detectCoachPlaybookSituation(ctx) ??
      resolveCoachKnowledgeSituation({
        focus,
        verdict: ctx.decision?.verdict ?? null,
        limitingFactor: ctx.decision?.limitingFactorDomain ?? null,
        hasActivePain: (ctx.physical?.length ?? 0) > 0,
      }),
  };
  const [thresholdBlock, executionBlock, memoryBlock, knowledgeBlock] = await Promise.all([
    loadFtpConfidenceBlock(athleteId, start),
    // Read as of today: a week that starts later has recorded nothing yet.
    loadExecutionDigestBlock(athleteId, new Date()),
    loadLearningMemoryBlock(athleteId, start),
    Promise.resolve(
      formatKnowledgeRagBlock(
        retrieveCoachKnowledgeWithCorrection(
          buildCoachKnowledgeQuery(knowledgeCues),
          knowledgeCues,
        ),
      ),
    ),
  ]);
  return buildPlanPrompt({
    days,
    start,
    focus: focus ?? undefined,
    contextText: formatCoachContext(ctx, planContextSections(start, new Date())),
    thresholdBlock: thresholdBlock + executionBlock,
    memoryBlock,
    knowledgeBlock,
    goalBlock,
    macroBlock,
    agendaBlock,
    dayFrame: formatDayFrame({
      start,
      days,
      restrictions: [...(ctx.travel ?? []), ...(ctx.constraints ?? []), ...asked],
      availability: ctx.trainingAvailability,
      activityStatus,
      upcoming: ctx.upcomingPlanned ?? [],
      races: ctx.races ?? [],
      focus: focus ?? undefined,
    }),
  });
}

/** Reads the athlete for a week: what the engine is given, or the model's prompt. */
export async function preparePlan(
  athleteId: string,
  parsed: PlanRequest,
  budgetWarning = false,
): Promise<PreparedPlan> {
  const start = startOfDay(parsed.startDate ?? new Date());
  return usesWeekEngine()
    ? prepareEngineWeek(athleteId, parsed, start, budgetWarning)
    : prepareModelWeek(athleteId, parsed, start, budgetWarning);
}

/** What a week is generated from, whichever writes it. */
export type PreparedPlan = {
  start: Date;
  days: number;
  goalId: string | null;
  /** The model's prompt; empty for the engine. */
  prompt: string;
  /** The engine's reading of the athlete; null for the model. */
  engine: EngineReading | null;
  asked: ReturnType<typeof askedRestrictions>;
  budgetWarning: boolean;
  facts: PlanFact[];
};

/** The engine reads the athlete once, through the Gate (ADR-201, ADR-202). */
async function prepareEngineWeek(
  athleteId: string,
  parsed: PlanRequest,
  start: Date,
  budgetWarning: boolean,
): Promise<PreparedPlan> {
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
    prompt: '',
    engine: reading,
    asked,
    budgetWarning,
    facts:
      targetLoad === null
        ? reading.facts
        : [...reading.facts, { kind: 'target_load', value: Math.round(targetLoad) }],
  };
}

async function prepareModelWeek(
  athleteId: string,
  parsed: PlanRequest,
  start: Date,
  budgetWarning: boolean,
): Promise<PreparedPlan> {
  const { ctx, busySummary, goal, activityStatus, days, focus, goalId, travelResolved, planPhase } =
    await buildPlanGenerationContext(athleteId, parsed, start);
  const asked = askedRestrictions(focus, start, days);
  const prompt = await buildModelPrompt({
    ctx,
    busySummary,
    goal,
    activityStatus,
    days,
    focus,
    travelResolved,
    planPhase,
    start,
    athleteId,
    asked,
  });

  const lastDay = addDays(start, days);
  return {
    start,
    days,
    goalId: goalId ?? null,
    prompt,
    engine: null,
    asked,
    budgetWarning,
    facts: planFacts({
      ctx,
      busySummary,
      goal,
      travel: (ctx.travel ?? []).flatMap((trip: CoachContext['travel'][number]) => {
        const label = trip.label ?? trip.locationLabel;
        const isInWeek =
          new Date(`${trip.startDate}T00:00:00`) < lastDay &&
          new Date(`${trip.endDate}T00:00:00`) >= start;
        return label && isInWeek ? [{ label }] : [];
      }),
      targetLoad: travelResolved.targetLoad,
      start,
    }),
  };
}

export type PlanRequest = z.infer<typeof coachPlanRequestSchema>;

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

/** Asks the coach for the week, then dates it, runs the Gate and records the decisions. */
export async function generatePlan(
  athleteId: string,
  prepared: PreparedPlan,
  progress: {
    onPartial: (value: unknown) => void;
    onReasoning?: (delta: string) => void;
    /** The week is written: it is now dated, checked by the Gate and recorded. */
    onWritten?: () => void;
  },
  feature: AiUsageFeature = 'coach',
): Promise<PlanPayload> {
  if (prepared.engine) {
    const week = buildWeek(prepared.engine.input);
    progress.onPartial(week);
    progress.onWritten?.();
    return finalizePlan(athleteId, week, prepared);
  }
  const { output, usage } = await withCoachTrace(
    { traceName: 'coach-plan', athleteId, tags: ['plan'] },
    () =>
      runStructuredCoachStream({
        schema: coachPlanGenerationSchema,
        system: SYSTEM_PROMPT,
        prompt: prepared.prompt,
        reasoning: COACH_REASONING_LEVEL.plan,
        schemaInPrompt: true,
        onReasoning: progress.onReasoning ?? (() => {}),
        onPartial: progress.onPartial,
      }),
  );
  void recordAiUsage(athleteId, feature, { ...usage, model: COACH_STRUCTURED_MODEL });
  progress.onWritten?.();
  return finalizePlan(athleteId, output, prepared);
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
          onReasoning: (delta) => send({ type: 'reasoning', delta }),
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
  rawOutput: unknown,
  { start, days, goalId, asked, engine }: PreparedPlan,
): Promise<PlanPayload> {
  {
    const normalized = normalizeCoachPlanGeneration(rawOutput, days);
    if (!normalized.ok) {
      console.error('[coach/plan] normalize failed', normalized.issues);
      throw new Error(
        normalized.issues[0] ?? 'Le coach a renvoyé une proposition incomplète. Réessaie.',
      );
    }
    const output = normalized.plan;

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
    }));

    // The Gate reads the athlete as they are now. A day still to come has no night behind it:
    // its empty reading passes for low confidence and withholds every hard session of the week.
    const now = new Date();
    // The engine read the athlete for this week already; the model's week is read now.
    const { context: gateContext, snapshot } = engine
      ? engine
      : await buildGateContext({
          athleteId,
          trainingDayId: computeTrainingDayId(start > now ? now : start),
          proposals,
          goalId,
          planWindow: { start, days },
          asked,
          restedReading: true,
        });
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
    const [profile, zones] = engine
      ? [engine.profile, gateContext.trainingZones ?? []]
      : await Promise.all([getAthleteProfile(athleteId), getTrainingZoneNotes(athleteId)]);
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
      throw new Error(
        'Aucune séance exploitable : le coach n’a proposé que des séances à éviter pour toi en ce moment. Précise ta demande et réessaie.',
      );
    }

    return {
      summary: sanitizeCoachCopy(output.summary),
      startDate: format(start, 'yyyy-MM-dd'),
      sessions: sessionsWithDecisionId,
      gate: keptGate,
    };
  }
}
