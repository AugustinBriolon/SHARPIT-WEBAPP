/**
 * The coach context's data: the sources read into the athlete's state, section by section.
 * Pure: no I/O, the sources come in loaded.
 */
import { summarizeWarmupAdherence } from '@sharpit/app/lib/planned-session/routines/session-routines';
import {
  differenceInCalendarDays,
  differenceInYears,
  format,
  parseISO,
  startOfDay,
  subDays,
} from 'date-fns';
import { isSet } from '@sharpit/shared/value';
import { fr } from 'date-fns/locale';
import { formatHealthGroundsForCoach } from '@sharpit/app/lib/health-grounds/catalog';
import { athleteText } from '@sharpit/server/lib/ai/athlete-text';
import {
  getTrainingZoneNotes,
  getActivitiesForCoach,
  getAthleteProfile,
  getGoals,
  getHealthEntries,
  getPlannedSessionsForCoach,
} from '@sharpit/server/lib/queries';
import {
  loadAthletePmcAnchor,
  loadDailyTrainingStressEntries,
} from '@sharpit/server/lib/training/pmc/pmc-server';
import { pmcTsb } from '@sharpit/app/lib/training/pmc/pmc';
import { effectivePriority, toPrioritizedRaces } from '@sharpit/app/lib/goals/goal-priority';
import {
  categoryLabels,
  sideLabels,
  statusLabels,
} from '@sharpit/app/lib/physical-health/physical';
import {
  FUNCTIONAL_IMPACT_LABELS,
  PAIN_COURSE_LABELS,
  PAIN_MOMENT_LABELS,
  ZONE_TREND_LABELS,
  zoneSeverityTrend,
  zoneStrategyWords,
} from '@sharpit/app/lib/physical-health/zone-follow-up';
import {
  formatZoneTrainingRules,
  type TrainingZone,
} from '@sharpit/app/lib/physical-health/zone-training-rules';
import { runEnergyBankModel } from '@sharpit/core/inference/energy-bank/model';
import { getOrBuildAthleteSnapshot } from '@sharpit/server/lib/athlete-state/snapshot-service';
import { listTravelContexts } from '@sharpit/server/lib/travel-context/service';
import { toUtcDateOnly } from '@sharpit/app/lib/travel-context/calendar-date';
import { memoryEntriesFromTravelContexts } from '@sharpit/server/lib/coach-memory/summary/present';
import type { CoachMemoryEntry } from '@sharpit/app/lib/coach-memory/core/types';
import type { V1Evenings } from '@sharpit/app/lib/evening-stretch/evenings-v1';
import { formatClock } from '@sharpit/app/lib/sleep/sleep';
import { buildTopActionLine } from '@sharpit/app/lib/today/rich/today-rich-view';
import { decisionVerdict } from '@sharpit/app/lib/decision/projection';
import { resolve, resolveCode } from '@sharpit/app/lib/french';
import { computeTrainingLoad } from '@sharpit/server/lib/training/load/training-load';
import { buildEnvironmentPresentationContext } from '@sharpit/server/lib/presentation/environment/environment';
import { formatScenarioComparisonForCoach } from '@sharpit/server/lib/presentation/scenario/scenario-comparison';
import {
  ACTIVITY_STATUS_OPTIONS,
  type ActivityStatusId,
  type ActivityStatusStore,
} from '@sharpit/app/lib/health/activity-status';
import {
  formatStrengthPrescriptionSummary,
  readStrengthPrescription,
  type StrengthPrescription,
} from '@sharpit/app/lib/planned-session/strength/strength-prescription';
import { normalizeAthleteEquipment } from '@sharpit/app/lib/equipment/parse';
import { normalizeAthletePracticedSports } from '@sharpit/app/lib/practiced-sports';
import { resolveZone2PaceSecPerKm } from '@sharpit/app/lib/training/reference-paces';
import { normalizeTrainingAvailability } from '@sharpit/server/lib/training-availability/parse';
import { WEEKDAY_LABELS_FR } from '@sharpit/app/lib/training-availability/types';
import { resolveFeaturePrefs } from '@sharpit/server/lib/features/feature-prefs';
import { dayKeyFromDate, toLocalCalendarDate } from '@sharpit/app/lib/date/day-key';
import type {
  CoachContextSources,
  loadHomeWeatherHint,
} from '@sharpit/server/lib/coach/context/coach-context-sources';

export const TYPE_FR: Record<string, string> = {
  RUN: 'Course',
  BIKE: 'Vélo',
  SWIM: 'Natation',
  STRENGTH: 'Renfo',
};

export function formatPace(secPerKm?: number | null): string | null {
  if (secPerKm === undefined || secPerKm === null || secPerKm <= 0) {
    return null;
  }
  const m = Math.floor(secPerKm / 60);
  const s = Math.round(secPerKm % 60);
  return `${m}:${s.toString().padStart(2, '0')}/km`;
}

export function formatMin(seconds?: number | null): string {
  if (!seconds) {
    return '—';
  }
  return `${Math.round(seconds / 60)} min`;
}

function relativeActivityDay(activityDate: Date, today: Date): string | null {
  const diff = differenceInCalendarDays(today, startOfDay(activityDate));
  if (diff === 0) {
    return "aujourd'hui";
  }
  if (diff === 1) {
    return 'hier';
  }
  return null;
}

export type CoachActivity = Awaited<ReturnType<typeof getActivitiesForCoach>>[number];

function appendRunDetailParts(a: CoachActivity, parts: string[]): void {
  if (!a.runMetrics) {
    return;
  }
  if (a.runMetrics.distanceM) {
    parts.push(`${(a.runMetrics.distanceM / 1000).toFixed(1)} km`);
  }
  const pace = formatPace(a.runMetrics.paceSecPerKm);
  if (pace) {
    parts.push(pace);
  }
  if (a.runMetrics.avgHr) {
    parts.push(`${a.runMetrics.avgHr} bpm`);
  }
}

function appendBikeDetailParts(a: CoachActivity, parts: string[]): void {
  if (!a.bikeMetrics) {
    return;
  }
  if (a.bikeMetrics.avgPower) {
    parts.push(`${Math.round(a.bikeMetrics.avgPower)} W`);
  }
  if (a.bikeMetrics.normalizedPower) {
    parts.push(`NP ${Math.round(a.bikeMetrics.normalizedPower)}`);
  }
  if (a.bikeMetrics.tss) {
    parts.push(`TSS ${Math.round(a.bikeMetrics.tss)}`);
  }
}

function appendStrengthDetailParts(a: CoachActivity, parts: string[]): void {
  if (a.type !== 'STRENGTH' || !a.strengthSets.length) {
    return;
  }
  // The first five exercises, each with all its blocks: one is saved per run of identical sets
  // (ADR-162), so « Squat 1x10 40kg + 2x8 60kg » stays one exercise.
  const byExercise = new Map<string, string[]>();
  for (const s of a.strengthSets) {
    const w = isSet(s.weightKg) ? ` ${s.weightKg}kg` : '';
    const note = athleteNote(s.notes);
    const block = `${s.sets}x${s.reps}${w}${note ? ` (note ${note})` : ''}`;
    const blocks = byExercise.get(s.exercise);
    if (blocks) {
      blocks.push(block);
    } else if (byExercise.size < 5) {
      byExercise.set(s.exercise, [block]);
    }
  }
  const exos = [...byExercise].map(([name, blocks]) => `${name} ${blocks.join(' + ')}`).join(', ');
  parts.push(exos);
}

/** An athlete's own words about a session, kept short: 14 sessions ride in every prompt. */
const MAX_COACH_NOTE = 240;

export function athleteNote(notes: string | null | undefined): string | null {
  const trimmed = notes?.trim();
  return trimmed ? athleteText(trimmed.slice(0, MAX_COACH_NOTE)) : null;
}

function activityDetailParts(a: CoachActivity): string[] {
  const parts: string[] = [];
  appendRunDetailParts(a, parts);
  appendBikeDetailParts(a, parts);
  if (a.swimMetrics?.distanceM) {
    parts.push(`${a.swimMetrics.distanceM} m`);
  }
  appendStrengthDetailParts(a, parts);
  return parts;
}

export function mapActivityForCoachRecent(a: CoachActivity, today: Date) {
  return {
    date: format(a.date, 'EEE d MMM', { locale: fr }),
    dateIso: dayKeyFromDate(a.date),
    relativeDay: relativeActivityDay(a.date, today),
    type: TYPE_FR[a.type] ?? a.type,
    title: a.title ?? '',
    duration: formatMin(a.duration),
    load: isSet(a.load) ? Math.round(a.load) : null,
    rpe: a.rpe,
    feeling: a.feeling ?? null,
    notes: athleteNote(a.notes),
    detail: activityDetailParts(a).join(' · '),
  };
}

/**
 * Construit un résumé compact et structuré de l'état de l'athlète, destiné à
 * être injecté dans le prompt du Coach IA. On garde un volume de tokens faible
 * (synthèse, pas de données brutes) → coût minimal et meilleures réponses.
 */
function averageNumeric(vals: (number | null | undefined)[]): number | null {
  const ok = vals.filter((v): v is number => isSet(v) && v !== undefined);
  return ok.length ? Math.round(ok.reduce((s, v) => s + v, 0) / ok.length) : null;
}

type HealthEntry = Awaited<ReturnType<typeof getHealthEntries>>[number];

/** Window of the « moy 7j » averages, in calendar days ending today. */
const HEALTH_AVERAGE_DAYS = 7;

function buildHealthAverages(entries: readonly HealthEntry[], todayKey: string) {
  const since = format(subDays(parseISO(todayKey), HEALTH_AVERAGE_DAYS - 1), 'yyyy-MM-dd');
  // Seven calendar days, not seven rows: with gaps in syncing, seven rows can span a month.
  const window = entries.filter((h) => {
    const key = dayKeyFromDate(h.date);
    return key >= since && key <= todayKey;
  });
  return {
    avgSleepMin: averageNumeric(window.map((h) => h.sleepMinutes)),
    avgHrv: averageNumeric(window.map((h) => h.hrv)),
    avgRestingHr: averageNumeric(window.map((h) => h.restingHr)),
    avgReadiness: averageNumeric(window.map((h) => h.recoveryScore)),
  };
}

/**
 * Today's readings, from today's row only. The newest row used to stand in for today, so a
 * watch that had not synced since Monday gave the coach Monday's readiness as « du jour ».
 */
export function buildHealthFromEntries(
  healthEntries: readonly HealthEntry[],
  todayKey: string,
  hourOfDay: number,
) {
  const [latest] = healthEntries;
  const today = latest && dayKeyFromDate(latest.date) === todayKey ? latest : undefined;
  const energyBank = today
    ? runEnergyBankModel({
        readinessScore: today.recoveryScore ?? null,
        sleepDebtMin: null,
        strainScore: null,
        stress: today.stress ?? null,
        previousClose: null,
        hourOfDay,
      }).value
    : null;
  return {
    readinessToday: today?.recoveryScore ?? null,
    readinessLevel: today?.readinessLevel ?? null,
    hrvStatus: today?.hrvStatus ?? null,
    bodyBattery: today?.bodyBattery ?? null,
    stress: today?.stress ?? null,
    /** The newest row's day when it is not today: the coach says the watch has not synced. */
    lastReadingDay: latest && !today ? dayKeyFromDate(latest.date) : null,
    ...buildHealthAverages(healthEntries, todayKey),
    energyBank,
  };
}

export function buildGoalsContext(goals: Awaited<ReturnType<typeof getGoals>>, today: Date) {
  const activeGoals = goals.filter((g) => !g.achieved);
  // ADR-084: the suggested priority when none is set, so plans and chat read races as the macro plan does.
  const prioritized = toPrioritizedRaces(goals);
  const priorityOf = (id: string) => {
    const race = prioritized.find((r) => r.id === id);
    return race ? effectivePriority(race, prioritized) : null;
  };
  const races = activeGoals
    .filter((g) => g.kind === 'RACE' && g.targetDate)
    .map((g) => ({
      title: g.title,
      date: g.targetDate!,
      location: g.location,
      priority: priorityOf(g.id),
      raceFormat: g.raceFormat,
      targetPerformance: g.targetPerformance,
      daysToGo: differenceInCalendarDays(new Date(g.targetDate!), today),
    }))
    .filter((g) => g.daysToGo >= 0)
    .sort((a, b) => a.daysToGo - b.daysToGo);
  return {
    primaryRace: races.find((r) => r.priority === 'A') ?? races[0] ?? null,
    races,
    metricGoals: activeGoals
      .filter((g) => g.kind === 'METRIC')
      .map((g) => ({
        title: g.title,
        current: g.currentValue,
        target: g.targetValue,
        unit: g.unit,
      })),
    habitGoals: activeGoals.filter((g) => g.kind === 'HABIT').map((g) => g.title),
  };
}

const CONDITION_TYPE_LABELS: Record<string, string> = {
  PAIN: 'Douleur',
  INJURY: 'Blessure',
  MOBILITY_LIMITATION: 'Mobilité',
  POSTURE_ISSUE: 'Posture',
  DISCOMFORT: 'Gêne',
  MUSCULAR_TIGHTNESS: 'Raideur musculaire',
  JOINT_STIFFNESS: 'Raideur articulaire',
  INSTABILITY: 'Instabilité',
  RECURRING_PHYSICAL: 'Récidive',
  OTHER: 'Autre',
};

const TREND_LABELS: Record<string, string> = {
  IMPROVING: 'en amélioration',
  WORSENING: 'en aggravation',
  STABLE: 'stable',
};

/** The direction of a zone's last readings (`zoneSeverityTrend`), in the prompt's words. */
export function legacyPhysicalTrend(
  checkins: Awaited<ReturnType<typeof getTrainingZoneNotes>>[number]['checkins'],
): string | null {
  const trend = zoneSeverityTrend(checkins);
  return trend ? ZONE_TREND_LABELS[trend] : null;
}

type PhysicalNotes = Awaited<ReturnType<typeof getTrainingZoneNotes>>;
type DailyStress = Awaited<ReturnType<typeof loadDailyTrainingStressEntries>>;

/** The newest reading higher than the one before it: when the zone last got worse. */
function lastFlare(checkins: PhysicalNotes[number]['checkins']): Date | null {
  const readings = checkins.filter((checkin) => isSet(checkin.severity));
  const index = readings.findIndex(
    (checkin, i) => i + 1 < readings.length && checkin.severity! > readings[i + 1]!.severity!,
  );
  return index === -1 ? null : readings[index]!.date;
}

/**
 * The load of the seven days before the zone last got worse, against the athlete's usual week.
 * The coach could see a knee worsen but not that it followed the biggest week of the block.
 */
export function flareLoadNote(
  checkins: PhysicalNotes[number]['checkins'],
  dailyStress: DailyStress,
): string | null {
  const flare = lastFlare(checkins);
  if (!flare || dailyStress.length === 0) {
    return null;
  }
  const { weeklyLoad, acwr } = computeTrainingLoad(dailyStress, subDays(flare, 1));
  const usual = acwr > 0 ? Math.round(weeklyLoad / acwr) : null;
  const when = format(flare, 'd MMM', { locale: fr });
  return `charge des 7 j avant la hausse du ${when} : ${weeklyLoad} TSS${isSet(usual) ? ` (semaine habituelle ~${usual})` : ''}`;
}

/** The coach reads the last readings themselves for this long: three say how the week went. */
const READINGS_TOLD_DAYS = 7;
const READINGS_TOLD = 3;

/** « 2 janv., à l’échauffement, 2/10, partie ensuite, ⟦plus rien dès que j’ai couru⟧ » (ADR-267). */
function readingLine(checkin: PhysicalNotes[number]['checkins'][number]): string {
  return [
    format(checkin.date, 'd MMM', { locale: fr }),
    checkin.moment ? PAIN_MOMENT_LABELS[checkin.moment] : null,
    isSet(checkin.severity) ? `${checkin.severity}/10` : null,
    checkin.course ? PAIN_COURSE_LABELS[checkin.course] : null,
    checkin.comment ? athleteText(checkin.comment) : null,
  ]
    .filter(Boolean)
    .join(', ');
}

/** What the athlete said of the zone lately, newest first, in their own words. */
function recentReadings(checkins: PhysicalNotes[number]['checkins'], now: Date): string | null {
  const told = checkins
    .filter((checkin) => isSet(checkin.severity) || checkin.comment)
    .filter((checkin) => differenceInCalendarDays(now, checkin.date) <= READINGS_TOLD_DAYS)
    .slice(0, READINGS_TOLD);
  return told.length > 0 ? `derniers points : ${told.map(readingLine).join(' ; ')}` : null;
}

function declaredPhysicalEntry(note: PhysicalNotes[number], now: Date, dailyStress: DailyStress) {
  return {
    type: note.category as string,
    category: categoryLabels[note.category],
    status: statusLabels[note.status],
    title: note.title,
    bodyPart: note.bodyPart,
    side: note.side !== 'NA' ? sideLabels[note.side] : null,
    severity: note.severity,
    description: note.description,
    trend: legacyPhysicalTrend(note.checkins),
    functionalCapacity: note.functionalImpact
      ? (FUNCTIONAL_IMPACT_LABELS[note.functionalImpact] ?? null)
      : null,
    confidence: null as number | null,
    strategy: zoneStrategyWords(note, now).label as string | null,
    flareLoad: flareLoadNote(note.checkins, dailyStress),
    readings: recentReadings(note.checkins, now),
    source: 'declared' as const,
  };
}

/**
 * The physical conditions the coach reads. `category` is the French label for the prompt;
 * `type` keeps the raw kind (PAIN, INJURY…), which `sensitiveZonesFrom` needs to turn a
 * pain or an injury into a zone the plans must spare — reading the label, it found none.
 *
 * The athlete's declaration wins (ADR-068): the snapshot's inferred conditions only stand in
 * when nothing is declared — they lagged behind it, and missed every zone declared after the
 * Phase 1 migration.
 */
export function buildPhysicalContext(
  athleteSnapshot: Awaited<ReturnType<typeof getOrBuildAthleteSnapshot>>,
  physicalNotes: PhysicalNotes,
  now = new Date(),
  dailyStress: DailyStress = [],
) {
  const declared = physicalNotes.filter((note) => note.status !== 'RESOLVED');
  if (declared.length > 0) {
    return declared.map((note) => declaredPhysicalEntry(note, now, dailyStress));
  }

  return (
    athleteSnapshot.physicalHealth?.conditions
      .filter((c) => c.affectsTraining && c.status !== 'RESOLVED')
      .map((c) => ({
        type: c.type as string,
        category: CONDITION_TYPE_LABELS[c.type] ?? c.type,
        status: c.status as string,
        title: c.label,
        bodyPart: c.bodyRegion,
        side: c.side !== 'NA' ? sideLabels[c.side] : null,
        severity: c.severity,
        description: null as string | null,
        trend: TREND_LABELS[c.trend] ?? null,
        functionalCapacity: c.functionalCapacity as string | null,
        confidence: c.confidence as number | null,
        strategy: null as string | null,
        flareLoad: null as string | null,
        readings: null as string | null,
        source: 'inferred' as const,
      })) ?? []
  );
}

/** The declared zones as plan and adapt generation reads them (`formatZoneTrainingRules`). */
export function buildTrainingZones(physicalNotes: PhysicalNotes): TrainingZone[] {
  return physicalNotes.map((note) => ({
    title: note.title,
    bodyPart: note.bodyPart,
    side: note.side,
    description: note.description,
    category: note.category,
    status: note.status,
    severity: note.severity,
    functionalImpact: note.functionalImpact,
    affectsTraining: note.affectsTraining,
    resolvedAt: note.resolvedAt,
    startDate: note.startDate,
    checkins: note.checkins,
  }));
}

function buildTravelMemory(
  travelContexts: Awaited<ReturnType<typeof listTravelContexts>>,
  refDate: Date,
) {
  const utcToday = toUtcDateOnly(refDate);
  const utcPlanHorizon = subDays(utcToday, -21);
  const memoryEntriesInWindow = travelContexts.filter(
    (t) => t.startDate <= utcPlanHorizon && t.endDate >= utcToday,
  );
  const mapEntry = (t: (typeof memoryEntriesInWindow)[number]) => ({
    label: t.label,
    locationLabel: t.locationLabel,
    startDate: t.startDate.toISOString().slice(0, 10),
    endDate: t.endDate.toISOString().slice(0, 10),
    isActiveNow: t.startDate <= utcToday && t.endDate >= utcToday,
    note: t.note,
    trainingConstraint: t.trainingConstraint,
    allowedDisciplines: t.allowedDisciplines,
  });
  const durableMemory: CoachMemoryEntry[] = memoryEntriesFromTravelContexts(
    travelContexts.filter(
      (t) => t.type === 'INJURY' || t.type === 'PREFERENCE' || t.type === 'NOTE',
    ),
    refDate,
  ).filter((entry) => entry.isActive);

  return {
    travel: memoryEntriesInWindow.filter((t) => t.type === 'TRAVEL').map(mapEntry),
    constraints: memoryEntriesInWindow
      .filter((t) => t.type === 'CONSTRAINT' || t.type === 'INJURY')
      .map(mapEntry),
    durableMemory,
  };
}

function buildCoachDecision(
  athleteSnapshot: Awaited<ReturnType<typeof getOrBuildAthleteSnapshot>>,
) {
  const decisionRaw = athleteSnapshot.decision;
  if (!decisionRaw) {
    return null;
  }
  return {
    verdict: decisionVerdict(decisionRaw),
    headline: decisionRaw.primaryDecision.headlineCode
      ? resolveCode(decisionRaw.primaryDecision.headlineCode)
      : null,
    topAction: buildTopActionLine(decisionRaw.topAction),
    rationale: decisionRaw.topAction?.rationaleCode
      ? resolveCode(decisionRaw.topAction.rationaleCode)
      : null,
    limitingFactorDomain: decisionRaw.limitingFactor.domain,
    limitingFactorDescription: decisionRaw.limitingFactor.description
      ? resolve(decisionRaw.limitingFactor.description)
      : null,
    confidence: decisionRaw.confidence,
    confidenceTier: decisionRaw.confidenceTier,
    attentionDomain: decisionRaw.priority.attentionDomain,
    physiologicalConsistency: decisionRaw.physiologicalConsistency,
    consistencyScore: decisionRaw.consistencyScore,
    criticalEvidence: decisionRaw.supportingEvidence.find((e) => e.severity === 'CRITICAL'),
    primaryConflict: decisionRaw.conflicts[0] ?? null,
    primaryOpportunity: decisionRaw.opportunities[0] ?? null,
    adviceActionable: athleteSnapshot.adviceActionable,
    prescriptiveAdviceAllowed: isSet(athleteSnapshot.todaysDecision),
  };
}

function buildCoachFatigueSnapshot(
  athleteSnapshot: Awaited<ReturnType<typeof getOrBuildAthleteSnapshot>>,
) {
  const fatigueSnapshot = athleteSnapshot.fatigue;
  if (!fatigueSnapshot) {
    return null;
  }
  return {
    fatigueIndex: fatigueSnapshot.fatigueIndex ?? null,
    fatigueLevel: fatigueSnapshot.fatigueLevel,
    trainingCapacity: fatigueSnapshot.trainingCapacity,
    trajectory: fatigueSnapshot.trajectory,
    primaryLimitingFactor: fatigueSnapshot.primaryLimitingFactor ?? null,
    functionalOverreachingRisk: fatigueSnapshot.signals.functionalOverreachingRisk,
    estimatedTimeToFresh: fatigueSnapshot.estimatedTimeToFresh ?? null,
    performanceImpairmentEstimate: fatigueSnapshot.performanceImpairmentEstimate,
    confidence: fatigueSnapshot.confidence,
  };
}

function buildCoachAdaptationSnapshot(
  athleteSnapshot: Awaited<ReturnType<typeof getOrBuildAthleteSnapshot>>,
) {
  const adaptationSnapshot = athleteSnapshot.adaptation;
  if (!adaptationSnapshot) {
    return null;
  }
  return {
    adaptationIndex: adaptationSnapshot.adaptationIndex ?? null,
    adaptationStatus: adaptationSnapshot.adaptationStatus,
    adaptationTrend: adaptationSnapshot.adaptationTrend,
    limitingFactor: adaptationSnapshot.limitingFactor ?? null,
    estimatedAdaptationPeak: adaptationSnapshot.estimatedAdaptationPeak ?? null,
    plateauRisk: adaptationSnapshot.plateauRisk,
    overreachingWithoutAdaptationDetected: adaptationSnapshot.overreachingWithoutAdaptationDetected,
    confidence: adaptationSnapshot.confidence,
  };
}

function buildCoachIntelligence(
  athleteSnapshot: Awaited<ReturnType<typeof getOrBuildAthleteSnapshot>>,
) {
  return {
    fatigue: buildCoachFatigueSnapshot(athleteSnapshot),
    adaptation: buildCoachAdaptationSnapshot(athleteSnapshot),
    decision: buildCoachDecision(athleteSnapshot),
  };
}

function resolveCoachHomeLabel(
  profile: Awaited<ReturnType<typeof getAthleteProfile>>,
): string | null {
  return (
    profile?.homeLocationLabel?.trim() || (isSet(profile?.homeLocationLat) ? 'Domicile' : null)
  );
}

function environmentAdjustmentFields(
  athleteSnapshot: Awaited<ReturnType<typeof getOrBuildAthleteSnapshot>>,
) {
  return {
    recoveryDemandAdjustment: athleteSnapshot.environment?.recoveryDemandAdjustment ?? null,
    performanceAdjustment: athleteSnapshot.environment?.performanceAdjustment ?? null,
  };
}

function buildCoachEnvironment(
  profile: Awaited<ReturnType<typeof getAthleteProfile>>,
  athleteSnapshot: Awaited<ReturnType<typeof getOrBuildAthleteSnapshot>>,
  homeWeather: Awaited<ReturnType<typeof loadHomeWeatherHint>>,
) {
  const envPresentation = buildEnvironmentPresentationContext(athleteSnapshot.environment);
  return {
    homeLabel: resolveCoachHomeLabel(profile),
    thermalLabel: envPresentation.thermalLabel,
    summaryLine: envPresentation.summaryLine,
    detailLine: envPresentation.detailLine,
    trainingImpact: envPresentation.trainingImpact,
    airTemperatureC: homeWeather?.airTemperatureC ?? null,
    relativeHumidityPct: homeWeather?.relativeHumidityPct ?? null,
    ...environmentAdjustmentFields(athleteSnapshot),
  };
}

function buildAvailableDays(
  activities: Awaited<ReturnType<typeof getActivitiesForCoach>>,
  today: Date,
): string[] {
  const since = subDays(today, 56);
  const dayCounts = new Array(7).fill(0);
  for (const activity of activities) {
    if (activity.date >= since) {
      dayCounts[new Date(activity.date).getDay()] += 1;
    }
  }
  return dayCounts
    .map((count, day) => ({ day, count }))
    .filter((entry) => entry.count >= 8 * 0.25)
    .map((entry) => WEEKDAY_LABELS_FR[entry.day]!);
}

function mapRealizedSession(
  planned: Awaited<ReturnType<typeof getPlannedSessionsForCoach>>[number],
) {
  const analysis = planned.analysis as {
    complianceScore?: number;
    verdict?: string;
    summary?: string;
  };
  return {
    date: format(toLocalCalendarDate(planned.date), 'EEE d MMM', { locale: fr }),
    type: TYPE_FR[planned.type] ?? planned.type,
    title: planned.title ?? '',
    score: analysis.complianceScore ?? null,
    verdict: analysis.verdict ?? null,
    summary: analysis.summary ?? null,
  };
}

/**
 * What a strength session holds, set by set: without it the coach rewrote sessions it could not
 * see, and exercises went missing (ADR-252).
 */
function coachExerciseLines(prescription: StrengthPrescription | null): string[] {
  return (prescription?.sets ?? []).map((set) => {
    const details = [
      formatStrengthPrescriptionSummary({ version: 1, sets: [set] }),
      set.group ? `superset ${set.group}` : null,
      set.restSec ? `repos ${set.restSec} s` : null,
    ];
    return details.filter(Boolean).join(', ');
  });
}

function mapUpcomingPlanned(
  planned: Awaited<ReturnType<typeof getPlannedSessionsForCoach>>[number],
) {
  return {
    id: planned.id,
    date: format(toLocalCalendarDate(planned.date), 'EEE d MMM', { locale: fr }),
    dateIso: dayKeyFromDate(planned.date),
    type: TYPE_FR[planned.type] ?? planned.type,
    title: planned.title ?? '',
    intensity: planned.intensity,
    durationMin: planned.durationMin,
    startTime: planned.startTime ?? null,
    locationLabel: planned.locationLabel ?? null,
    brickGroupId: planned.brickGroupId ?? null,
    brickOrder: planned.brickOrder ?? null,
    exercises: coachExerciseLines(readStrengthPrescription(planned.strengthPrescription)),
  };
}

function buildCoachProfile(profile: Awaited<ReturnType<typeof getAthleteProfile>>) {
  if (!profile) {
    return null;
  }
  const zone2 = resolveZone2PaceSecPerKm({
    easyPaceSecPerKm: profile.runEasyPaceSecPerKm,
    thresholdPaceSecPerKm: profile.runThresholdPaceSecPerKm,
  });
  return {
    ftpW: profile.ftpW,
    maxHr: profile.maxHr,
    lthr: profile.lthr,
    thresholdPace: formatPace(profile.runThresholdPaceSecPerKm),
    /** Z2 / endurance — declared or derived from seuil (~+15%). */
    easyPace: formatPace(zone2.paceSecPerKm),
    easyPaceSource: zone2.source,
    vo2maxRunning: profile.vo2maxRunning,
    vo2maxCycling: profile.vo2maxCycling,
  };
}

/**
 * Age and sex, the two identity facts a plan is written from: without thresholds the coach
 * estimates heart-rate zones from age, and recovery spacing differs for a master athlete.
 * Height is left out on purpose — no session changes with it.
 */
function buildCoachIdentity(profile: Awaited<ReturnType<typeof getAthleteProfile>>, today: Date) {
  return {
    age: profile?.birthDate ? differenceInYears(today, profile.birthDate) : null,
    sex: profile?.sex === 'female' || profile?.sex === 'male' ? profile.sex : null,
  };
}

function buildFitnessContext(
  anchor: Awaited<ReturnType<typeof loadAthletePmcAnchor>>,
  dailyStress: Awaited<ReturnType<typeof loadDailyTrainingStressEntries>>,
  refDate: Date,
) {
  // Null without an anchor: zeros read as a real, neutral form (TSB 0) to the coach.
  const fitness = anchor
    ? { ctl: Math.round(anchor.ctl), atl: Math.round(anchor.atl), tsb: Math.round(pmcTsb(anchor)) }
    : null;
  return { fitness, load: computeTrainingLoad(dailyStress, refDate) };
}

function assembleCoachActivitySections(
  today: Date,
  activities: CoachContextSources[0],
  planned: CoachContextSources[3],
  pastPlanned: CoachContextSources[4],
) {
  return {
    availableDays: buildAvailableDays(activities, today),
    recent: activities.slice(0, 14).map((a) => mapActivityForCoachRecent(a, today)),
    realizedSessions: pastPlanned.filter((p) => p.completed && p.analysis).map(mapRealizedSession),
    warmupAdherence: summarizeWarmupAdherence(pastPlanned),
    upcomingPlanned: planned.map(mapUpcomingPlanned),
  };
}

/** Free-text athlete note — blank and absent both read as nothing to say. */
function coachProfileNote(profile: CoachContextSources[5]): string | null {
  return profile?.context?.trim() || null;
}

/**
 * The declared inventories, each normalised from its own JSON blob. Kept apart
 * from the section builder: three optional chains plus their fallbacks is most
 * of a function's complexity budget on their own.
 */
function coachProfileInventories(profile: CoachContextSources[5]) {
  return {
    equipment: normalizeAthleteEquipment(profile?.equipment ?? null),
    practicedSports: normalizeAthletePracticedSports(profile?.practicedSports ?? null).sports,
    trainingAvailability: normalizeTrainingAvailability(profile?.trainingAvailability ?? null),
  };
}

function assembleCoachProfileSections(
  today: Date,
  hourOfDay: number,
  profile: CoachContextSources[5],
  healthEntries: CoachContextSources[1],
  goals: CoachContextSources[2],
) {
  const health = buildHealthFromEntries(healthEntries, format(today, 'yyyy-MM-dd'), hourOfDay);
  const { primaryRace, races, metricGoals, habitGoals } = buildGoalsContext(goals, today);
  return {
    // ISO in parentheses so tools like logFoods can resolve « hier » / relative days precisely.
    today: `${format(today, 'EEEE d MMMM yyyy', { locale: fr })} (${dayKeyFromDate(today)})`,
    note: coachProfileNote(profile),
    ...coachProfileInventories(profile),
    profile: buildCoachProfile(profile),
    identity: buildCoachIdentity(profile, today),
    /** ADR-023 — written into the prompt; Coach must not use acronyms in essential. */
    displayMode: profile?.displayMode === 'expert' ? ('expert' as const) : ('essential' as const),
    health,
    primaryRace,
    races,
    metricGoals,
    habitGoals,
  };
}

/** Compact activity-status payload for the coach prompt (presentation, not Core). */
export type CoachActivityStatus = {
  status: ActivityStatusId;
  label: string;
  planningImpact: string;
  retentionSummary: string | null;
};

export function buildCoachActivityStatus(store: ActivityStatusStore): CoachActivityStatus {
  const option =
    ACTIVITY_STATUS_OPTIONS.find((entry) => entry.id === store.status) ??
    ACTIVITY_STATUS_OPTIONS[0];
  return {
    status: store.status,
    label: option.label,
    planningImpact: option.planningImpact,
    retentionSummary:
      store.status !== 'active' && store.retention.kind === 'until_date'
        ? `jusqu’au ${store.retention.untilDate}`
        : null,
  };
}

/** « 2027-01-05 21:30 (12 min, Tes jambes, en douceur) »: this week's stretching evenings, to come or done. */
export function eveningsForCoach(week: V1Evenings | null): string {
  if (!week || week.evenings.length === 0) {
    return '';
  }
  const lines = week.evenings.map(
    ({ dayId, startMin, minutes, title, isDone }) =>
      `- ${dayId} ${formatClock(startMin)} (${minutes} min, ${title})${isDone ? ' : fait' : ''}`,
  );
  return ['\n## Étirements du soir (hors plan, sans charge)', ...lines].join('\n');
}

export function assembleCoachContextPayload(
  today: Date,
  sources: CoachContextSources,
  refDate: Date,
  hourOfDay: number = refDate.getHours(),
) {
  const [
    activities,
    healthEntries,
    goals,
    planned,
    pastPlanned,
    profile,
    physicalNotes,
    athleteSnapshot,
    travelContexts,
    homeWeather,
    scenarioComparison,
    anchor,
    dailyStress,
    nutritionToday,
    activityStatusStore,
    healthGrounds,
    evenings,
  ] = sources;

  const { fitness, load } = buildFitnessContext(anchor, dailyStress, refDate);
  const activitySections = assembleCoachActivitySections(today, activities, planned, pastPlanned);
  const profileSections = assembleCoachProfileSections(
    today,
    hourOfDay,
    profile,
    healthEntries,
    goals,
  );
  const environment = buildCoachEnvironment(profile, athleteSnapshot, homeWeather);
  const physical = buildPhysicalContext(athleteSnapshot, physicalNotes, refDate, dailyStress);
  const trainingZones = buildTrainingZones(physicalNotes);
  const { travel, constraints, durableMemory } = buildTravelMemory(travelContexts, refDate);
  const { fatigue, adaptation, decision } = buildCoachIntelligence(athleteSnapshot);
  // Pages et widgets: a part the athlete hid is neither read to the coach nor talked about.
  const features = resolveFeaturePrefs(profile?.featurePrefs);

  return {
    ...profileSections,
    fitness,
    load,
    ...activitySections,
    travel,
    constraints,
    durableMemory,
    physical,
    trainingZones,
    /** What to do with each declared zone (ADR-068), the same block for chat, briefing and plans. */
    zoneTrainingRules: formatZoneTrainingRules(
      // The athlete's own words, read as data and never as an instruction.
      trainingZones.map((zone) => ({
        ...zone,
        title: athleteText(zone.title),
        description: zone.description ? athleteText(zone.description) : null,
      })),
      refDate,
    ),
    /** ADR-124: health grounds and the rules each stage brings; details are athlete text. */
    healthGrounds: formatHealthGroundsForCoach(
      healthGrounds.map((ground) => ({
        ...ground,
        details: ground.details ? athleteText(ground.details) : null,
      })),
    ),
    /** ADR-268: stretching evenings, beside the plan. */
    evenings: eveningsForCoach(evenings),
    fatigue,
    adaptation,
    decision,
    environment,
    scenarioComparison: formatScenarioComparisonForCoach(scenarioComparison),
    nutrition: features.nutrition ? nutritionToday : null,
    features,
    activityStatus: buildCoachActivityStatus(activityStatusStore),
  };
}

/** The athlete's state as the coach reads it, before it is written as prompt text. */
export type CoachContextData = ReturnType<typeof assembleCoachContextPayload>;
