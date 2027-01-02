import { currentLocale, inAnswerLanguage } from '@sharpit/server/lib/locale/locale-context';
import { generateText } from 'ai';
import { isSet } from '@sharpit/shared/value';
import { formatSeances } from '@sharpit/shared/french-plural';
import {
  addDays,
  differenceInCalendarDays,
  format,
  startOfDay,
  startOfWeek,
  subDays,
} from 'date-fns';
import { fr } from 'date-fns/locale';
import { COACH_MODEL, coachAsyncGatewayOptions, isCoachConfigured } from '@sharpit/server/lib/ai';
import {
  buildCoachContext,
  formatCoachContext,
} from '@sharpit/server/lib/coach/context/coach-context';
import {
  COACH_COPY_STYLE_RULE,
  sanitizeCoachCopy,
} from '@sharpit/app/lib/coach/sanitize-coach-copy';
import { recordAiUsage } from '@sharpit/server/lib/ai/usage';
import { usualWeeklyLoad } from '@sharpit/server/lib/coach/review-week';
import { prisma } from '@sharpit/db/client';
import {
  getActivities,
  getAthleteProfile,
  getHealthEntries,
  getPlannedSessions,
} from '@sharpit/server/lib/queries';
import {
  analyzeSleep,
  formatClock,
  formatDuration,
  type SleepEntryInput,
} from '@sharpit/app/lib/sleep/sleep';
import { isStravaOnly } from '@sharpit/server/lib/activity/list/activity-dedup';
import { loadDailyTrainingStressEntries } from '@sharpit/server/lib/training/pmc/pmc-server';
import {
  isExpertMode,
  toDisplayMode,
  type DisplayMode,
} from '@sharpit/app/lib/preferences/display-mode';

const TYPE_FR: Record<string, string> = {
  RUN: 'Course',
  BIKE: 'Vélo',
  SWIM: 'Natation',
  STRENGTH: 'Renfo',
};

/**
 * Density-aware like every other reading in the app (ADR-023): 'essential'
 * keeps the same underlying figures but never prints the technical acronyms
 * (TSS, TSB, ACWR, CTL/ATL) — only 'expert' athletes asked to see that
 * vocabulary. The facts fed to the model still carry the raw numbers either
 * way; this only constrains what makes it into the written narrative.
 */
function buildWeeklySystem(mode: DisplayMode): string {
  const formLine = isExpertMode(mode)
    ? '2-3 phrases : volume réalisé vs prévu, respect du plan, et état de forme global (charge, TSB). Cite des chiffres clés, acronymes inclus (TSS, TSB, ACWR).'
    : '2-3 phrases : volume réalisé vs prévu, respect du plan, et état de forme global (charge, fraîcheur) en langage clair. Jamais d\'acronymes techniques (interdits : TSS, TSB, ACWR, CTL, ATL). Dis "ta fraîcheur reste bonne" ou "ta charge a bien progressé", jamais "TSB +12" ou "ACWR 1.37".';

  return `Tu es le coach d'endurance personnel de l'athlète. Tu rédiges sa RÉTROSPECTIVE HEBDOMADAIRE (weekly wrap) : un bilan de la semaine écoulée, factuel et actionnable, basé uniquement sur ses données réelles fournies plus bas.

Structure imposée (markdown concis, pas de titre de niveau 1) :
## Bilan d'entraînement
${formLine}

## Sommeil & récupération
2-3 phrases sur la qualité du sommeil de la semaine (durée, score, phases profond/REM, régularité des horaires) et son impact sur la récupération (HRV, FC repos, readiness). Sois précis avec les chiffres du sommeil.

## Ce qui a bien marché
Liste à puces de 1 à 3 points, chacun en 12 mots au plus, un fait daté ou chiffré par puce (une séance clé réussie, la régularité, un bon sommeil). Rien d'autre qu'une liste.

## Écarts à surveiller
Liste à puces de 1 à 3 points, chacun en 12 mots au plus : écarts au plan, fatigue, sommeil court, charge trop haute. Rien d'autre qu'une liste.

## Focus semaine prochaine
Une seule phrase nommant la **qualité** de semaine à viser (ex. volume aérobie, seuil, VMA, allure spécifique, deload, reprise) et pourquoi, cohérente avec la forme et l'objectif.

## Une action
Une seule puce : l'action concrète n°1 à faire dès lundi (15 mots au plus). Pas d'autres puces.

Règles : reste concis (12-20 lignes au total). Chaque phrase porte un fait tiré des données ci-dessous : aucune phrase de remplissage ni de constat que les données ne montrent pas (ex. « tes articulations ont été préservées »). La charge se compare à la semaine habituelle donnée, jamais à la seule semaine précédente. Ne parle d'une douleur ou d'une blessure que si elle a changé cette semaine ou doit changer la suivante. Une posture ou une raideur n'est ni une douleur ni un écart : ne la cite jamais dans les écarts à surveiller. "Une action" vise une séance ou une habitude de la semaine qui vient, concrète et datée quand le plan le permet. Les listes sont lues d'un coup d'œil : faits courts, sans phrase d'introduction. Appuie-toi sur les chiffres réels, ne les invente pas. Dans "Bilan d'entraînement" et "Sommeil & récupération", mets en **gras** (markdown) les 2-3 chiffres ou notions les plus importants de chaque section — pas plus. Respecte IMPÉRATIVEMENT les douleurs/blessures. Tutoie l'athlète, en français. Sois bienveillant mais honnête.

${COACH_COPY_STYLE_RULE}`;
}

function utcDateOnly(d: Date): Date {
  return new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()));
}

/** Lundi de la semaine contenant `d` (ou de la semaine précédente). */
export function weekStartFor(d: Date): Date {
  return startOfWeek(startOfDay(d), { weekStartsOn: 1 });
}

function avg(values: (number | null | undefined)[]): number | null {
  const ok = values.filter((v): v is number => isSet(v));
  return ok.length ? ok.reduce((s, v) => s + v, 0) / ok.length : null;
}

function sum(values: (number | null | undefined)[]): number {
  return values.reduce<number>((s, v) => s + (v ?? 0), 0);
}

/**
 * Série de 7 points (lundi→dimanche) pour un sparkline dans le bilan hebdo —
 * `null` un jour sans donnée, pas 0 (0 mentirait sur "aucune charge ce jour-là"
 * vs "pas mesuré"). Défaut : somme des valeurs du jour (charge) ; passer une
 * `reduce` pour une moyenne (score de sommeil, un seul relevé/jour la plupart
 * du temps mais on ne suppose pas).
 */
function buildDailySeries<T>(
  weekStart: Date,
  rows: T[],
  options: {
    getDate: (row: T) => Date | string;
    getValue: (row: T) => number | null | undefined;
    reduce?: (values: number[]) => number;
  },
): (number | null)[] {
  const { getDate, getValue, reduce = sum } = options;
  const buckets: number[][] = Array.from({ length: 7 }, () => []);
  for (const row of rows) {
    const offset = differenceInCalendarDays(new Date(getDate(row)), weekStart);
    if (offset < 0 || offset > 6) {
      continue;
    }
    const value = getValue(row);
    if (isSet(value)) {
      buckets[offset].push(value);
    }
  }
  return buckets.map((values) => (values.length ? reduce(values) : null));
}

interface WeekActivity {
  date: Date | string;
  type: string;
  duration: number | null;
  source: string | null;
}

/**
 * The week's sessions by sport, counted from `activities` dated in [weekStart, weekStart + 7 days).
 * The figures the athlete reads count every session; the model's count leaves out the Strava-only
 * ones (ADR-126), and `unreadByModel` says how many it cannot see.
 */
export function summarizeWeekActivities(activities: WeekActivity[], weekStart: Date) {
  const weekEnd = addDays(weekStart, 7);
  const inWeek = activities.filter((a) => {
    const d = new Date(a.date);
    return d >= weekStart && d < weekEnd;
  });
  const summarize = (rows: WeekActivity[]) => {
    const byType = new Map<string, { count: number; durationMin: number }>();
    for (const a of rows) {
      const key = TYPE_FR[a.type] ?? a.type;
      const cur = byType.get(key) ?? { count: 0, durationMin: 0 };
      cur.count += 1;
      cur.durationMin += a.duration ? Math.round(a.duration / 60) : 0;
      byType.set(key, cur);
    }
    return {
      sessionsDone: rows.length,
      totalDurationMin: Math.round(sum(rows.map((a) => a.duration)) / 60),
      byType: [...byType.entries()].map(([type, v]) => ({ type, ...v })),
    };
  };
  const readable = inWeek.filter((a) => !isStravaOnly(a.source));
  return {
    all: summarize(inWeek),
    model: summarize(readable),
    unreadByModel: inWeek.length - readable.length,
  };
}

export type { WeeklyStats } from '@sharpit/app/lib/coach/weekly-stats';
import type { WeeklyStats } from '@sharpit/app/lib/coach/weekly-stats';

/**
 * Construit les statistiques de la semaine [weekStart, weekStart+6] : `stats` (ce que l'athlète
 * lit, toutes séances comptées) et `modelStats` (ce que le modèle lit, sans les séances Strava seules).
 */
async function buildWeeklyStats(
  athleteId: string,
  weekStart: Date,
): Promise<{ stats: WeeklyStats; modelStats: WeeklyStats; unreadByModel: number }> {
  const weekEnd = addDays(weekStart, 6);
  const prevStart = subDays(weekStart, 7);

  const [activities, planned, health, trainingStress] = await Promise.all([
    // Every session: the figures are deterministic (ADR-126 keeps only the model's copy apart).
    getActivities(athleteId, { limit: 200 }),
    getPlannedSessions(athleteId, { from: weekStart, to: weekEnd }),
    getHealthEntries(athleteId, 21),
    // Same Core-derived TSS as the ACWR gauge and fitness chart (pmc-server.ts) —
    // raw Activity.load is a bare provider passthrough (Garmin TSS only for
    // power-based sessions, Strava TSS only from power since ADR-174) and is
    // null for most run/hike/swim activities, which silently summed to 0 here.
    loadDailyTrainingStressEntries(athleteId, { refDate: addDays(weekEnd, 1) }),
  ]);

  const week = summarizeWeekActivities(activities, weekStart);

  const loadInWeek = trainingStress.filter(
    (t) => t.date >= weekStart && t.date <= addDays(weekEnd, 1),
  );
  const loadInPrev = trainingStress.filter((t) => t.date >= prevStart && t.date < weekStart);

  const compliance = planned
    .filter((p) => p.completed && p.analysis)
    .map((p) => (p.analysis as { complianceScore?: number }).complianceScore)
    .filter((v): v is number => isSet(v));

  const weekHealth = health.filter((h) => {
    const d = new Date(h.date);
    return d >= weekStart && d <= addDays(weekEnd, 1);
  });

  const sleepView = analyzeSleep(weekHealth as unknown as SleepEntryInput[]);

  const stats: WeeklyStats = {
    weekStart: format(weekStart, 'yyyy-MM-dd'),
    weekEnd: format(weekEnd, 'yyyy-MM-dd'),
    sessionsDone: week.all.sessionsDone,
    sessionsPlanned: planned.length,
    sessionsCompleted: planned.filter((p) => p.completed).length,
    totalLoad: Math.round(sum(loadInWeek.map((t) => t.load))),
    totalDurationMin: week.all.totalDurationMin,
    prevTotalLoad: Math.round(sum(loadInPrev.map((t) => t.load))),
    usualLoad: usualWeeklyLoad(trainingStress, format(weekStart, 'yyyy-MM-dd')),
    dailyLoad: buildDailySeries(weekStart, loadInWeek, {
      getDate: (t) => t.date,
      getValue: (t) => t.load,
    }),
    dailySleepScore: buildDailySeries(weekStart, weekHealth, {
      getDate: (h) => h.date,
      getValue: (h) => h.sleepScore,
      reduce: (values) => avg(values)!,
    }),
    byType: week.all.byType,
    avgComplianceScore: compliance.length ? Math.round(avg(compliance)!) : null,
    sleep: {
      avgDurationMin: sleepView.avg.durationMin,
      avgScore: sleepView.avg.score,
      avgDeepPct: sleepView.avg.deepPct,
      avgRemPct: sleepView.avg.remPct,
      regularityMin: sleepView.regularityMin,
      recommendedBedtimeMin: sleepView.recommendedBedtimeMin,
    },
    recovery: {
      avgReadiness: avg(weekHealth.map((h) => h.recoveryScore)),
      avgHrv: avg(weekHealth.map((h) => h.hrv)),
      avgRestingHr: avg(weekHealth.map((h) => h.restingHr)),
    },
  };
  return {
    stats,
    modelStats: { ...stats, ...week.model },
    unreadByModel: week.unreadByModel,
  };
}

/** Against the usual week, never the one before: after a big one, an ordinary week read as a fall. */
export function formatWeeklyVolumeLine(stats: WeeklyStats): string {
  const usual = stats.usualLoad ?? 0;
  const loadDelta = usual > 0 ? Math.round(((stats.totalLoad - usual) / usual) * 100) : null;
  return `Volume : ${formatSeances(stats.sessionsDone)}, ${formatDuration(stats.totalDurationMin)}, charge ${stats.totalLoad}${
    isSet(loadDelta)
      ? ` (${loadDelta > 0 ? '+' : ''}${loadDelta}% vs semaine habituelle ${usual})`
      : ''
  }.`;
}

function formatWeeklySleepLine(sleep: WeeklyStats['sleep']): string {
  const sleepBits = [
    isSet(sleep.avgDurationMin) ? `durée moy ${formatDuration(sleep.avgDurationMin)}` : null,
    isSet(sleep.avgScore) ? `score moy ${sleep.avgScore}/100` : null,
    isSet(sleep.avgDeepPct) ? `profond ${sleep.avgDeepPct}%` : null,
    isSet(sleep.avgRemPct) ? `REM ${sleep.avgRemPct}%` : null,
    isSet(sleep.regularityMin) ? `régularité ±${sleep.regularityMin} min` : null,
    isSet(sleep.recommendedBedtimeMin)
      ? `coucher conseillé ${formatClock(sleep.recommendedBedtimeMin)}`
      : null,
  ].filter(Boolean);
  return `Sommeil : ${sleepBits.length ? sleepBits.join(' · ') : 'données limitées'}.`;
}

function formatWeeklyRecoveryLine(recovery: WeeklyStats['recovery']): string | null {
  const recBits = [
    isSet(recovery.avgReadiness) ? `readiness moy ${Math.round(recovery.avgReadiness)}/100` : null,
    isSet(recovery.avgHrv) ? `HRV moy ${Math.round(recovery.avgHrv)} ms` : null,
    isSet(recovery.avgRestingHr) ? `FC repos moy ${Math.round(recovery.avgRestingHr)} bpm` : null,
  ].filter(Boolean);
  return recBits.length ? `Récupération : ${recBits.join(' · ')}.` : null;
}

/** The app sorts the review by its headings: in English they must be exactly these. */
function englishHeadings(): string {
  return currentLocale() === 'en'
    ? `\nUse exactly these English headings, in this order: ## Training summary, ## Sleep & recovery, ## What went well, ## Gaps to watch, ## Focus for next week, ## One action.`
    : '';
}

function formatWeeklyStats(stats: WeeklyStats, unreadByModel = 0): string {
  const lines: string[] = [];
  const start = new Date(`${stats.weekStart}T00:00:00`);
  const end = new Date(`${stats.weekEnd}T00:00:00`);
  lines.push(
    `## Semaine du ${format(start, 'd MMM', { locale: fr })} au ${format(end, 'd MMM yyyy', { locale: fr })}`,
  );
  lines.push(formatWeeklyVolumeLine(stats));
  if (unreadByModel > 0) {
    lines.push(
      "Attention : d'autres séances de la semaine viennent d'une source que tu ne lis pas. Le volume et le nombre de séances ci-dessus sont donc incomplets : ne les commente pas, ne les juge ni faibles ni forts, appuie-toi sur le plan et la charge.",
    );
  }

  if (stats.byType.length) {
    lines.push(
      `Répartition : ${stats.byType
        .map((t) => `${t.type} ${t.count} (${formatDuration(t.durationMin)})`)
        .join(' · ')}.`,
    );
  }
  lines.push(
    `Plan : ${stats.sessionsCompleted}/${stats.sessionsPlanned} ${
      stats.sessionsPlanned > 1 ? 'séances planifiées réalisées' : 'séance planifiée réalisée'
    }${
      isSet(stats.avgComplianceScore) ? `, conformité moyenne ${stats.avgComplianceScore}/100` : ''
    }.`,
  );
  lines.push(formatWeeklySleepLine(stats.sleep));

  const recoveryLine = formatWeeklyRecoveryLine(stats.recovery);
  if (recoveryLine) {
    lines.push(recoveryLine);
  }

  return lines.join('\n');
}

/** Génère le texte de la rétro hebdo (sans la persister). */
export async function generateWeeklyReviewContent(
  athleteId: string,
  weekStart: Date,
): Promise<{ content: string; stats: WeeklyStats }> {
  const [{ stats, modelStats, unreadByModel }, ctx, profile] = await Promise.all([
    buildWeeklyStats(athleteId, weekStart),
    buildCoachContext(athleteId, addDays(weekStart, 6)),
    getAthleteProfile(athleteId),
  ]);
  // Contexte global de l'athlète (objectifs, forme, blessures, planifié à venir),
  // pris à la fin de la semaine concernée.

  const prompt = `${formatCoachContext(ctx)}

${formatWeeklyStats(modelStats, unreadByModel)}

Rédige la rétrospective hebdomadaire en suivant la structure imposée. Mets l'accent sur l'analyse du sommeil de la semaine et son lien avec la récupération et la performance.`;

  const { text, usage } = await generateText({
    model: COACH_MODEL,
    system:
      inAnswerLanguage(buildWeeklySystem(toDisplayMode(profile?.displayMode))) + englishHeadings(),
    prompt,
    providerOptions: coachAsyncGatewayOptions,
    telemetry: { functionId: 'coach-weekly-review' },
  });
  void recordAiUsage(athleteId, 'coach', { ...usage, model: COACH_MODEL });

  return { content: sanitizeCoachCopy(text.trim()), stats };
}

function presentWeeklyReview<T extends { content: string } | null>(row: T): T {
  if (!row) {
    return row;
  }
  return { ...row, content: sanitizeCoachCopy(row.content) };
}

/** Why no model writes an athlete's review: the coaching is Pro (ADR-097), then the AI consent. */
export type ComputedReviewReason = 'pro' | 'consent';

/**
 * The week's figures with no text: what an athlete no model writes for still reads (ADR-196).
 * Shaped as a stored review, its content empty, so a reader draws it the same way.
 */
export async function getComputedWeeklyReview(
  athleteId: string,
  refDate: Date,
  computedReason: ComputedReviewReason,
) {
  const { stats } = await buildWeeklyStats(athleteId, weekStartFor(refDate));
  return {
    id: `computed-${stats.weekStart}`,
    weekStart: stats.weekStart,
    content: '',
    stats,
    generatedAt: null,
    computedReason,
  };
}

/** Lit la rétro hebdo stockée pour la semaine contenant `refDate`. */
export async function getWeeklyReview(athleteId: string, refDate: Date = new Date()) {
  const row = await prisma.weeklyReview.findUnique({
    where: {
      athleteId_weekStart: { athleteId, weekStart: utcDateOnly(weekStartFor(refDate)) },
    },
  });
  return presentWeeklyReview(row);
}

/**
 * Rétro la plus récente, quelle que soit la semaine — évite au lecteur de
 * deviner si la dernière génération porte sur la semaine écoulée (cron du
 * dimanche) ou la semaine en cours (génération à la demande, `current: true`).
 */
export async function getLatestWeeklyReview(athleteId: string) {
  const row = await prisma.weeklyReview.findFirst({
    where: { athleteId },
    orderBy: { weekStart: 'desc' },
  });
  return presentWeeklyReview(row);
}

/**
 * Génère et stocke la rétro hebdo. Par défaut on traite la semaine ÉCOULÉE
 * (utile pour un cron lancé en début de semaine), sauf si `current` est vrai.
 */
export async function generateAndStoreWeeklyReview(
  athleteId: string,
  refDate: Date = new Date(),
  options: { current?: boolean } = {},
) {
  if (!isCoachConfigured()) {
    throw new Error('Coach IA non configuré (AI_GATEWAY_API_KEY manquante).');
  }
  const base = options.current ? refDate : subDays(weekStartFor(refDate), 1);
  const weekStart = weekStartFor(base);
  const { content, stats } = await generateWeeklyReviewContent(athleteId, weekStart);
  const date = utcDateOnly(weekStart);
  return prisma.weeklyReview.upsert({
    where: { athleteId_weekStart: { athleteId, weekStart: date } },
    create: { athleteId, weekStart: date, content, stats: stats as object },
    update: { content, stats: stats as object, generatedAt: new Date() },
  });
}

/** True si on est dimanche (pour déclenchement cron). */
export function isSunday(d: Date = new Date()): boolean {
  return d.getDay() === 0;
}

/** Nombre de jours écoulés depuis la fin de la semaine la plus récente revue. */
export function daysSinceWeekEnd(weekStart: Date, refDate = new Date()): number {
  return differenceInCalendarDays(refDate, addDays(weekStart, 6));
}
