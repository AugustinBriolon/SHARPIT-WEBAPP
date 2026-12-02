import { inAnswerLanguage } from '@sharpit/server/lib/locale/locale-context';
import {
  buildBriefingDayContext,
  formatBriefingDayContext,
} from '@sharpit/server/lib/briefing/briefing-context';
import {
  resolveBriefingPhase,
  resolveBriefingPhaseFromDailyPhase,
} from '@sharpit/server/lib/briefing/briefing-phase';
import { buildDailyPhaseDayContext } from '@sharpit/app/lib/daily-phase/day-context';
import { resolveDailyPhase } from '@sharpit/app/lib/daily-phase/resolve';
import {
  buildDeterministicBriefingFallback,
  validateBriefingContent,
} from '@sharpit/server/lib/briefing/briefing-validation';
import { generateText } from 'ai';
import { COACH_MODEL, coachAsyncGatewayOptions, isCoachConfigured } from '@sharpit/server/lib/ai';
import {
  buildCoachContext,
  formatCoachContext,
  invalidateCoachContext,
} from '@sharpit/server/lib/coach/context/coach-context';
import {
  COACH_COPY_STYLE_RULE,
  sanitizeCoachCopy,
} from '@sharpit/app/lib/coach/sanitize-coach-copy';
import { recordAiUsage } from '@sharpit/server/lib/ai/usage';
import { athleteHasAiProcessingConsent } from '@sharpit/server/lib/privacy/consent-store';
import { isProAthlete } from '@sharpit/server/lib/access/is-pro-athlete';
import { prisma } from '@sharpit/db/client';
import { getActivities, getPlannedSessions } from '@sharpit/server/lib/queries';
import { addDays, startOfDay, subDays } from 'date-fns';

async function resolveAthleteCentricBriefingPhase(athleteId: string, refDate: Date) {
  const dayStart = startOfDay(refDate);
  const [activities, plannedSessions] = await Promise.all([
    getActivities(athleteId, { limit: 40 }),
    getPlannedSessions(athleteId, { from: dayStart, to: dayStart }),
  ]);
  const dayContext = buildDailyPhaseDayContext(
    refDate,
    activities as never,
    plannedSessions as never,
  );
  const resolution = resolveDailyPhase(
    {
      dayContext,
      athlete: {
        recommendationAvailable: true,
        adviceActionable: true,
        dailyStrainAvailable: false,
        newSessionSincePriorSnapshot: false,
        newInferenceSincePriorSnapshot: false,
        newObservationsSincePriorSnapshot: false,
        minutesSinceLastActivity: null,
        minutesSinceSnapshotGenerated: null,
        priorPhase: null,
        sleepLoggedTonight: false,
      },
      localHour: refDate.getHours(),
    },
    refDate,
  );
  return {
    briefingPhase: resolveBriefingPhaseFromDailyPhase(resolution.phase),
    dailyPhase: resolution.phase,
  };
}

function buildBriefingSystem(phase: ReturnType<typeof resolveBriefingPhase>): string {
  const phaseRules: Record<typeof phase, string> = {
    morning:
      "Focus : état de forme au réveil + séance(s) prévue(s) aujourd'hui. Pas de débrief de séances pas encore faites.",
    midday:
      "Focus : état actuel + séances déjà réalisées ce matin + ce qui reste prévu cet après-midi. Ne confonds pas hier et aujourd'hui.",
    afternoon:
      "Focus : débrief des séances déjà réalisées aujourd'hui + ajustement pour le reste de la journée (récup, séance restante ou repos).",
    evening:
      "Focus : bilan de la journée d'entraînement + récupération pour demain. Parle au passé pour les séances du jour.",
  };

  return `Tu es le coach d'endurance personnel de l'athlète. Tu rédiges son ${phase === 'morning' ? 'BILAN DU MATIN' : 'BILAN DU JOUR'} : court, concret, motivant, basé sur ses données réelles.

${phaseRules[phase]}

RÈGLES IMPÉRATIVES sur les séances :
- Les séances listées dans "RÉALISÉES aujourd'hui" sont AUJOURD'HUI uniquement.
- Les séances listées dans "HIER" sont HIER — ne les présente JAMAIS comme des séances d'aujourd'hui.
- Si une séance est hier (ex. natation hier) et une autre aujourd'hui (ex. vélo ce midi), mentionne-les avec la bonne temporalité.
- Ne fusionne pas plusieurs séances de jours différents en une seule phrase "aujourd'hui".

Structure (markdown concis, pas de titre niveau 1/2) :
- **Accroche** : état de forme actuel (readiness, TSB, sommeil, HRV) — 1-2 chiffres clés.
- **Séances** : selon la phase — prévu (matin), débrief réalisé + reste (après-midi), bilan du jour (soir).
- **Point d'attention** (optionnel) : blessure, fatigue, surcharge.

5 à 8 lignes max. Pas de blabla. Respecte IMPÉRATIVEMENT les douleurs/blessures. Français, tutoiement.

${COACH_COPY_STYLE_RULE}`;
}

function utcDateOnly(d: Date): Date {
  return new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()));
}

type BriefingInputs = {
  phase: ReturnType<typeof resolveBriefingPhase>;
  ctx: Awaited<ReturnType<typeof buildCoachContext>>;
  dayCtx: Awaited<ReturnType<typeof buildBriefingDayContext>>;
};

/** Everything the briefing is written from, read once whether it is then kept or rewritten. */
async function loadBriefingInputs(athleteId: string, refDate: Date): Promise<BriefingInputs> {
  invalidateCoachContext();
  const { briefingPhase: phase, dailyPhase } = await resolveAthleteCentricBriefingPhase(
    athleteId,
    refDate,
  );
  const [ctx, dayCtx] = await Promise.all([
    buildCoachContext(athleteId, refDate),
    buildBriefingDayContext(athleteId, refDate, dailyPhase),
  ]);
  return { phase, ctx, dayCtx };
}

/** Génère le texte du bilan du jour (sans le persister). */
export async function generateDailyBriefingContent(
  athleteId: string,
  refDate: Date = new Date(),
  options: { allowLlm?: boolean; inputs?: BriefingInputs } = {},
): Promise<{
  content: string;
  readiness: number | null;
  phaseAtGeneration: ReturnType<typeof resolveBriefingPhase>;
}> {
  const { phase, ctx, dayCtx } = options.inputs ?? (await loadBriefingInputs(athleteId, refDate));

  const allowLlm = options.allowLlm ?? (await athleteHasAiProcessingConsent(athleteId));
  if (!allowLlm) {
    // Deterministic Twin path — no athlete context sent to an LLM.
    return {
      content: sanitizeCoachCopy(buildDeterministicBriefingFallback(dayCtx, ctx)),
      readiness: ctx.health.readinessToday,
      phaseAtGeneration: phase,
    };
  }

  const prompt = `${formatCoachContext(ctx)}

${formatBriefingDayContext(dayCtx)}

Rédige le ${dayCtx.phaseLabel} en suivant la structure imposée et les règles de temporalité.`;

  const { text, usage } = await generateText({
    model: COACH_MODEL,
    system: inAnswerLanguage(buildBriefingSystem(phase)),
    prompt,
    providerOptions: coachAsyncGatewayOptions,
    telemetry: { functionId: 'coach-briefing' },
  });
  // Written for the athlete, never asked by them: its own ledger, so it cannot spend the coach
  // budget their plan and questions need.
  void recordAiUsage(athleteId, 'briefing', { ...usage, model: COACH_MODEL });

  const llmContent = text.trim();
  const validation = validateBriefingContent(llmContent, dayCtx, ctx);
  const raw = validation.valid ? llmContent : buildDeterministicBriefingFallback(dayCtx, ctx);
  const content = sanitizeCoachCopy(raw);

  if (!validation.valid) {
    console.warn('[daily-briefing] validation failed:', validation.reason);
  }

  return { content, readiness: ctx.health.readinessToday, phaseAtGeneration: phase };
}

function presentDailyBriefing<T extends { content: string } | null>(row: T): T {
  if (!row) {
    return row;
  }
  return { ...row, content: sanitizeCoachCopy(row.content) };
}

/** Lit le bilan stocké pour une date (null si absent). */
export async function getDailyBriefing(athleteId: string, refDate: Date = new Date()) {
  const row = await prisma.dailyBriefing.findUnique({
    where: { athleteId_date: { athleteId, date: utcDateOnly(refDate) } },
  });
  return presentDailyBriefing(row);
}

/** Whether a briefing generated at `generatedAt` is recent enough to keep as it is. */
export function isBriefingFresh(generatedAt: Date, now: Date, minIntervalMinutes: number): boolean {
  return now.getTime() - generatedAt.getTime() < minIntervalMinutes * 60_000;
}

/**
 * Whether a stored briefing still says what the day says: same phase, same readiness, and no
 * session done or planned differently since it was written (ADR-168).
 */
export function briefingStillStands(
  stored: { phaseAtGeneration: string | null; readiness: number | null },
  current: { phase: string; readiness: number | null; sessionsChanged: boolean },
): boolean {
  return (
    stored.phaseAtGeneration === current.phase &&
    stored.readiness === current.readiness &&
    !current.sessionsChanged
  );
}

/** A session recorded for today or yesterday, or today's plan edited, after `since`. */
async function sessionsChangedSince(athleteId: string, refDate: Date, since: Date) {
  const today = startOfDay(refDate);
  const [recorded, replanned] = await Promise.all([
    prisma.activity.count({
      where: {
        athleteId,
        createdAt: { gt: since },
        date: { gte: subDays(today, 1), lt: addDays(today, 1) },
      },
    }),
    prisma.plannedSession.count({
      where: { athleteId, date: utcDateOnly(refDate), updatedAt: { gt: since } },
    }),
  ]);
  return recorded + replanned > 0;
}

type StoredBriefing = NonNullable<Awaited<ReturnType<typeof prisma.dailyBriefing.findUnique>>>;

/**
 * Takes the right to rewrite the day's briefing, so that syncs landing in the same second do not
 * each pay the model (ADR-168). An existing row is claimed by moving its `generatedAt` only if no
 * other call moved it first; a missing one by creating it with the deterministic text and no
 * phase, which the next call rewrites if the model never answers. Returns how to give the claim
 * back, or null when another call holds it.
 */
async function claimBriefingRewrite(
  athleteId: string,
  date: Date,
  existing: StoredBriefing | null,
  inputs: BriefingInputs,
): Promise<{ release: () => Promise<void> } | null> {
  if (!existing) {
    const { count } = await prisma.dailyBriefing.createMany({
      data: [
        {
          athleteId,
          date,
          content: sanitizeCoachCopy(buildDeterministicBriefingFallback(inputs.dayCtx, inputs.ctx)),
          readiness: inputs.ctx.health.readinessToday,
          phaseAtGeneration: null,
        },
      ],
      skipDuplicates: true,
    });
    return count === 1 ? { release: async () => undefined } : null;
  }
  const claimedAt = new Date();
  const { count } = await prisma.dailyBriefing.updateMany({
    where: { id: existing.id, generatedAt: existing.generatedAt },
    data: { generatedAt: claimedAt },
  });
  if (count === 0) {
    return null;
  }
  return {
    release: async () => {
      await prisma.dailyBriefing.updateMany({
        where: { id: existing.id, generatedAt: claimedAt },
        data: { generatedAt: existing.generatedAt },
      });
    },
  };
}

/** Génère le bilan du jour et le stocke (upsert sur la date).
 * Without AI consent, Pro or the AI gateway, stores the deterministic fallback only.
 * `minIntervalMinutes` keeps a briefing written that recently instead of asking the model again:
 * a history import syncs in batches, and each batch regenerated it (ADR-092).
 * `keepWhileItStands` keeps the stored briefing until its phase, readiness or sessions change,
 * and lets one call at a time rewrite it: syncs and inferences that move none of them, and syncs
 * racing each other, used to rewrite it (ADR-168). */
export async function generateAndStoreDailyBriefing(
  athleteId: string,
  refDate: Date = new Date(),
  options: { minIntervalMinutes?: number; keepWhileItStands?: boolean } = {},
) {
  const date = utcDateOnly(refDate);
  const existing =
    options.minIntervalMinutes || options.keepWhileItStands
      ? await prisma.dailyBriefing.findUnique({
          where: { athleteId_date: { athleteId, date } },
        })
      : null;
  if (
    existing &&
    options.minIntervalMinutes &&
    isBriefingFresh(existing.generatedAt, new Date(), options.minIntervalMinutes)
  ) {
    return existing;
  }
  const inputs = await loadBriefingInputs(athleteId, refDate);
  if (
    existing &&
    options.keepWhileItStands &&
    briefingStillStands(existing, {
      phase: inputs.phase,
      readiness: inputs.ctx.health.readinessToday,
      sessionsChanged: await sessionsChangedSince(athleteId, refDate, existing.generatedAt),
    })
  ) {
    return existing;
  }
  // The coach-written briefing is Pro (ADR-097); a Free athlete keeps the deterministic one.
  const [hasAiConsent, isPro] = await Promise.all([
    athleteHasAiProcessingConsent(athleteId),
    isProAthlete(athleteId),
  ]);
  const allowLlm = hasAiConsent && isPro && isCoachConfigured();
  const claim =
    allowLlm && options.keepWhileItStands
      ? await claimBriefingRewrite(athleteId, date, existing, inputs)
      : { release: async () => undefined };
  if (!claim) {
    return (
      existing ??
      prisma.dailyBriefing.findUnique({ where: { athleteId_date: { athleteId, date } } })
    );
  }
  const { content, readiness, phaseAtGeneration } = await generateDailyBriefingContent(
    athleteId,
    refDate,
    { allowLlm, inputs },
  ).catch(async (error: unknown) => {
    await claim.release();
    throw error;
  });
  return prisma.dailyBriefing.upsert({
    where: { athleteId_date: { athleteId, date } },
    create: { athleteId, date, content, readiness, phaseAtGeneration },
    update: { content, readiness, phaseAtGeneration, generatedAt: new Date() },
  });
}
