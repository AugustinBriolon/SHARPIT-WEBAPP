import { inAnswerLanguage } from '@sharpit/server/lib/locale/locale-context';
import { generateText, Output } from 'ai';
import { ATHLETE_TEXT_RULE } from '@sharpit/server/lib/ai/athlete-text';
import {
  COACH_MODEL,
  coachAnalysisGatewayOptions,
  isCoachConfigured,
} from '@sharpit/server/lib/ai';
import { canGenerateNarrativeForActivity } from '@sharpit/server/lib/access/narrative-access';
import { isActivityToday } from '@sharpit/app/lib/activity/list/activity-day';
import {
  AUTO_NARRATIVE_ACTIVITY_TYPES,
  isEligibleForActivityNarrative,
  NARRATIVE_ANALYSIS_SINCE,
  narrativeReadsActivityType,
} from '@sharpit/app/lib/activity/narrative/activity-narrative-config';
import { buildActivityNarrativeFacts } from '@sharpit/server/lib/activity/narrative/activity-narrative-facts';
import { withAnalysisRun } from '@sharpit/server/lib/analysis/analysis-run-store';
import { mapWithConcurrency } from '@sharpit/server/lib/async/map-with-concurrency';
import { recordAiUsage } from '@sharpit/server/lib/ai/usage';
import { athleteHasAiProcessingConsent } from '@sharpit/server/lib/privacy/consent-store';
import { prisma } from '@sharpit/db/client';
import { activityNarrativeSchema, type ActivityNarrative } from '@sharpit/app/lib/validators/coach';
import {
  COACH_COPY_STYLE_RULE,
  sanitizeCoachCopy,
} from '@sharpit/app/lib/coach/sanitize-coach-copy';
import {
  aiReadableActivityWhere,
  visibleActivityWhere,
} from '@sharpit/app/lib/query/activity-include';
import { isStravaOnly } from '@sharpit/server/lib/activity/list/activity-dedup';

/** Parallel LLM narratives after multi-activity import — keep low to avoid gateway bursts. */
const NARRATIVE_CONCURRENCY = 3;

const NARRATIVE_SYSTEM = `Tu es un entraîneur expert en endurance et en renforcement pour l'application SHARPIT.

On te fournit des FAITS structurés sur la séance ET le contexte athlète (récupération, sommeil, charge, seuils personnels, conditions physiques, environnement). Tu rédiges une analyse narrative courte en français.

OBJECTIF : croiser les dimensions. Pas seulement décrire la séance. Cherche des liens plausibles entre performance, récupération, charge récente, sommeil, conditions physiques et environnement.

RÈGLES :
- Appuie-toi UNIQUEMENT sur les faits fournis. N'invente aucun chiffre.
- Ne répète PAS mécaniquement distance, durée, TSS ou allure déjà visibles ailleurs sur la page : cite-les seulement s'ils servent de preuve à une interprétation (ex. « allure ralentie malgré FC modérée → chaleur ou fatigue cumulée »).
- Si readiness basse : cherche une cause probable dans sommeil/dette de sommeil, charge (ACWR/TSB), HRV ou condition physique active. Pas seulement la météo.
- Si une condition physique active existe (douleur, posture, sciatique…) et que la séance sollicite potentiellement cette zone, mentionne-la avec prudence et un point de vigilance concret.
- Compare la performance aux seuils personnels (LTHR, FTP, allure seuil) quand disponibles, plutôt qu'à des moyennes génériques seules.
- Technique : s'il existe une section « Technique », tu peux en tirer AU PLUS une remarque. Et seulement si elle change vraiment l'interprétation (dérive aérobie, intensité mal placée en zones, irrégularité marquante). Sinon, ignore la section. Interdit : conseils de forme permanents, cibles de cadence « idéales », pose du pied, « tu devrais » générique.
- Ton bienveillant, précis, sans jargon inutile.
- headline : une phrase accrocheuse orientée interprétation (max ~100 caractères).
- narrative : 2 à 4 phrases fluides avec au moins une connexion entre systèmes (pas une liste de stats). Intègre les chiffres clés dans le texte plutôt que sous forme de liste.
- Si peu de données contextuelles, dis-le honnêtement et concentre-toi sur ce qui est disponible.
- Mentionne les objectifs validés si présents.
- Si une section « Renforcement » est présente, c'est une séance de musculation : lis le volume, les charges et le RPE par exercice, relie-les à la récupération et à la charge récente. Ne parle ni d'allure ni de zones cardiaques.
- Si une section « Course » est présente, c'est une course préparée : dis d'abord ce qui a marché, puis où progresser (une ou deux pistes concrètes tirées des étapes, de la gestion d'effort ou de l'écart à l'objectif). Ton de coach, chaleureux et sobre : pas de superlatifs ni d'emphase.

${COACH_COPY_STYLE_RULE}

${ATHLETE_TEXT_RULE}`;

export async function setActivityNarrativeAnalysis(
  activityId: string,
  analysis: ActivityNarrative,
): Promise<void> {
  const analyzedAt = new Date();
  await prisma.activity.update({
    where: { id: activityId },
    data: {
      narrativeAnalysis: analysis,
      narrativeAnalyzedAt: analyzedAt,
    },
  });
}

/**
 * Génère et persiste l'analyse narrative si absente (ou si force=true).
 * Auto path is today-only; older sessions need force or allowHistorical (backfill).
 * Retourne true si une nouvelle analyse a été créée.
 *
 * Goal achievements are read from DB inside facts — no enrichGoalsWithProgress
 * on this path (achievements are already written at activity/goal sync time).
 */
/** `onRequest`: the athlete tapped « Générer », which also opens strength sessions. */
export type NarrativeRunOptions = {
  force?: boolean;
  allowHistorical?: boolean;
  onRequest?: boolean;
};

function narrativeAlreadyAnalyzed(
  existing: { narrativeAnalyzedAt: Date | null },
  force?: boolean,
): boolean {
  return Boolean(existing.narrativeAnalyzedAt && !force);
}

function narrativeBlockedByDatePolicy(
  existing: { date: Date },
  options?: NarrativeRunOptions,
): boolean {
  if (options?.force || options?.allowHistorical) {
    return false;
  }
  return !isActivityToday(existing.date);
}

async function shouldSkipNarrativeAnalysis(
  athleteId: string,
  activityId: string,
  options?: NarrativeRunOptions,
): Promise<boolean> {
  const existing = await prisma.activity.findFirst({
    where: { id: activityId, athleteId },
    select: {
      narrativeAnalyzedAt: true,
      date: true,
      type: true,
      narrativeAnalysis: true,
      source: true,
    },
  });
  return (
    !existing ||
    isStravaOnly(existing.source) ||
    !isEligibleForActivityNarrative(existing.date) ||
    !narrativeReadsActivityType(existing.type, Boolean(options?.onRequest)) ||
    narrativeAlreadyAnalyzed(existing, options?.force) ||
    narrativeBlockedByDatePolicy(existing, options)
  );
}

async function generateAndStoreNarrative(
  athleteId: string,
  activityId: string,
  facts: string,
): Promise<boolean> {
  const { output, usage } = await generateText({
    model: COACH_MODEL,
    output: Output.object({ schema: activityNarrativeSchema }),
    system: inAnswerLanguage(NARRATIVE_SYSTEM),
    prompt: facts,
    providerOptions: coachAnalysisGatewayOptions,
  });
  void recordAiUsage(athleteId, 'analysis', { ...usage, model: COACH_MODEL });

  if (!output) {
    return false;
  }

  await setActivityNarrativeAnalysis(activityId, {
    headline: sanitizeCoachCopy(output.headline),
    narrative: sanitizeCoachCopy(output.narrative),
  });
  return true;
}

export async function runActivityNarrativeAnalysis(
  athleteId: string,
  activityId: string,
  options?: NarrativeRunOptions,
): Promise<boolean> {
  if (!isCoachConfigured()) {
    return false;
  }

  if (await shouldSkipNarrativeAnalysis(athleteId, activityId, options)) {
    return false;
  }

  const access = await canGenerateNarrativeForActivity(athleteId);
  // Every path checks the AI consent here: a manual activity's save used to skip it.
  if (!access.allowed || !(await athleteHasAiProcessingConsent(athleteId))) {
    return false;
  }

  const facts = await buildActivityNarrativeFacts(athleteId, activityId);
  if (!facts) {
    return false;
  }

  // Recorded as a run so the athlete is told it landed, from whichever page
  // they are on when it does (ADR-036).
  let created = false;
  await withAnalysisRun(
    { athleteId, kind: 'ACTIVITY_NARRATIVE', targetId: activityId },
    async () => {
      created = await generateAndStoreNarrative(athleteId, activityId, facts);
    },
  );
  return created;
}

/** Lance l'analyse pour des activités nouvellement importées (best-effort, parallel). */
export async function runActivityNarrativeForIds(
  athleteId: string,
  activityIds: string[],
): Promise<void> {
  await mapWithConcurrency(activityIds, NARRATIVE_CONCURRENCY, async (id) => {
    try {
      await runActivityNarrativeAnalysis(athleteId, id);
    } catch (error) {
      console.error('[activity-narrative]', id, error);
    }
  });
}

/** Remplit les analyses manquantes depuis {@link NARRATIVE_ANALYSIS_SINCE}. */
export async function backfillActivityNarratives(athleteId: string): Promise<{
  eligible: number;
  created: number;
}> {
  if (!isCoachConfigured()) {
    return { eligible: 0, created: 0 };
  }

  const activities = await prisma.activity.findMany({
    where: {
      athleteId,
      ...visibleActivityWhere,
      ...aiReadableActivityWhere,
      narrativeAnalyzedAt: null,
      date: { gte: NARRATIVE_ANALYSIS_SINCE },
      type: { in: [...AUTO_NARRATIVE_ACTIVITY_TYPES] },
    },
    select: { id: true },
    orderBy: { date: 'asc' },
  });

  const outcomes = await mapWithConcurrency(activities, NARRATIVE_CONCURRENCY, async ({ id }) => {
    try {
      return await runActivityNarrativeAnalysis(athleteId, id, { allowHistorical: true });
    } catch (error) {
      console.error('[activity-narrative/backfill]', id, error);
      return false;
    }
  });
  const created = outcomes.filter(Boolean).length;

  return { eligible: activities.length, created };
}
