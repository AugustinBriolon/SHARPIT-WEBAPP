import { format as formatDate } from 'date-fns';
import { isSet } from '@sharpit/shared/value';
import { computeTrainingDayId } from '@sharpit/core/training/training-day';

/**
 * Calcul de la charge d'entraînement via le ratio Acute:Chronic Workload Ratio (ACWR).
 *
 * ACWR = Charge aiguë (7 derniers jours) / Charge chronique moyenne hebdomadaire
 *
 * Modèle : Rolling Average ACWR
 * Sources :
 * - Gabbett, T.J. (2016). "The training-injury prevention paradox" — British Journal of Sports Medicine
 * - Blanch & Gabbett (2016). Validation initiale ACWR dans sports collectifs
 * - Carey et al. (2017). Cohorte de 53 footballeurs australiens d'un seul club, pas une revue
 * - Impellizzeri et al. (2020). Critique : l'ACWR n'est pas une cause démontrée de blessure
 *
 * Seuils appliqués (voir ACWR_THRESHOLDS — cette liste doit rester alignée) :
 * - ACWR < 0.9 : Sous-charge, désentraînement progressif
 * - ACWR 0.9-1.3 : "Sweet spot", progression optimale
 * - ACWR 1.3-1.5 : Zone d'alerte, augmentation risque blessure
 * - ACWR > 1.5 : Zone de danger élevé (×2 à ×4 risque blessure selon études)
 *
 * LIMITATIONS :
 * - Développé sur sports collectifs (rugby, football) — extrapolation à l'endurance moins validée
 * - Sensible aux semaines de récupération (peut donner faux positif après deload)
 * - Ne tient pas compte du type de charge (intensité vs volume)
 * - Pas de consensus sur fenêtre optimale : 7:21, 7:28, ou 7:42 jours ?
 *
 * Recommandation : À utiliser en complément d'autres signaux (HRV, RPE, douleurs).
 * Pour endurance pure, le modèle CTL/ATL/TSB (analytics.ts) est plus robuste.
 */

/** Période aiguë : 7 derniers jours (charge récente immédiate) */
const ACUTE_DAYS = 7;

/** Période chronique : 42 derniers jours (charge de référence sur 6 semaines) */
const CHRONIC_DAYS = 42;

/** Nombre de semaines dans la période chronique (42j / 7j = 6 semaines) */
const CHRONIC_WEEKS = CHRONIC_DAYS / 7;

/**
 * Seuils ACWR basés sur Gabbett et al. (2016) et consensus littérature.
 * Des repères de prudence sur la montée de charge, pas une probabilité de blessure.
 */
export const ACWR_THRESHOLDS = {
  /** En dessous de 0.9 : sous-charge, pas de risque immédiat mais désentraînement progressif */
  UNDERLOAD: 0.9,
  /** Au-dessus de 1.3 : zone de risque accru de blessure selon méta-analyses */
  OVERLOAD_MODERATE: 1.3,
  /** Au-dessus de 1.5 : risque de blessure multiplié par 2-4 selon études */
  OVERLOAD_HIGH: 1.5,
} as const;

const epochDays = new Map<string, number>();

function dayIdToEpochDays(trainingDayId: string): number {
  const known = epochDays.get(trainingDayId);
  if (known !== undefined) {
    return known;
  }
  if (epochDays.size >= 50_000) {
    epochDays.clear();
  }
  const [year, month, day] = trainingDayId.split('-').map(Number);
  const epoch = Math.floor(Date.UTC(year, month - 1, day) / 86_400_000);
  epochDays.set(trainingDayId, epoch);
  return epoch;
}

const dayIds = new Map<number, string>();

/** The inverse of `dayIdToEpochDays`: what `addTrainingDays` gives, each day worked out once. */
function dayIdFromEpochDays(epoch: number): string {
  const known = dayIds.get(epoch);
  if (known !== undefined) {
    return known;
  }
  if (dayIds.size >= 50_000) {
    dayIds.clear();
  }
  const id = new Date(epoch * 86_400_000).toISOString().slice(0, 10);
  dayIds.set(epoch, id);
  return id;
}

function isWithinWindow(trainingDayId: string, anchorEpoch: number, windowDays: number) {
  const diff = anchorEpoch - dayIdToEpochDays(trainingDayId);
  return diff >= 0 && diff < windowDays;
}

function mean(values: number[]) {
  if (values.length === 0) {
    return 0;
  }
  return values.reduce((sum, value) => sum + value, 0) / values.length;
}

function stdDev(values: number[]) {
  if (values.length === 0) {
    return 0;
  }
  const avg = mean(values);
  const variance = values.reduce((sum, value) => sum + (value - avg) ** 2, 0) / values.length;
  return Math.sqrt(variance);
}

/**
 * Rolling acute/chronic load from per-day training stress.
 *
 * Entries are grouped by training day, so callers may pass either raw activities
 * or one synthetic entry per day. Prefer `loadDailyTrainingStressEntries`, which
 * supplies the Core's Training Stress: passing `Activity.load` directly means this
 * runs on a column that mixed Garmin's TSS with its EPOC training load for every
 * row written before the two were separated. See ADR-011.
 */
function fatigueFromAcwr(acwr: number): 'Low' | 'Medium' | 'High' {
  if (acwr >= ACWR_THRESHOLDS.OVERLOAD_MODERATE) {
    return 'High';
  }
  if (acwr >= ACWR_THRESHOLDS.UNDERLOAD) {
    return 'Medium';
  }
  return 'Low';
}

function sumLoadInWindow(
  loadByTrainingDay: Map<string, number>,
  refTrainingDayId: string,
  windowDays: number,
): number {
  const anchorEpoch = dayIdToEpochDays(refTrainingDayId);
  return Array.from(loadByTrainingDay.entries())
    .filter(([trainingDayId]) => isWithinWindow(trainingDayId, anchorEpoch, windowDays))
    .reduce((sum, [, load]) => sum + load, 0);
}

export type TrainingLoadResult = {
  dailyLoad: number;
  weeklyLoad: number;
  acwr: number;
  fatigue: 'Low' | 'Medium' | 'High';
  loadMonotony: number | null;
  loadStrain: number | null;
};

function buildTrainingLoadResult(input: {
  loadByTrainingDay: Map<string, number>;
  refTrainingDayId: string;
  acuteLoad: number;
  dailyLoad: number;
  chronicWeeklyAvg: number;
}): TrainingLoadResult {
  const { loadByTrainingDay, refTrainingDayId, acuteLoad, dailyLoad, chronicWeeklyAvg } = input;
  const refEpoch = dayIdToEpochDays(refTrainingDayId);
  const dailyLoads7d = Array.from({ length: ACUTE_DAYS }, (_, index) => {
    const dayId = dayIdFromEpochDays(refEpoch - (ACUTE_DAYS - 1 - index));
    return loadByTrainingDay.get(dayId) ?? 0;
  });

  const avgDailyLoad = mean(dailyLoads7d);
  const sdDailyLoad = stdDev(dailyLoads7d);
  const loadMonotony = sdDailyLoad > 0 ? avgDailyLoad / sdDailyLoad : null;
  const loadStrain = isSet(loadMonotony) ? acuteLoad * loadMonotony : null;
  const acwr = chronicWeeklyAvg > 0 ? acuteLoad / chronicWeeklyAvg : 0;

  return {
    dailyLoad: Math.round(dailyLoad),
    weeklyLoad: Math.round(acuteLoad),
    acwr: Number(acwr.toFixed(2)),
    fatigue: fatigueFromAcwr(acwr),
    loadMonotony: isSet(loadMonotony) ? Number(loadMonotony.toFixed(2)) : null,
    loadStrain: isSet(loadStrain) ? Math.round(loadStrain) : null,
  };
}

/**
 * The training day of an instant without `Intl` (ADR-203, ADR-204): with the default options it is
 * the Europe/Paris calendar date, and Paris has kept the EU summer-time rule since 1996 — from the
 * last Sunday of March to the last Sunday of October, both at 01:00 UTC. Outside 1996–2099 the
 * zone database decides, through `computeTrainingDayId`. `invariant-proofs.test.ts` checks every
 * hour against it.
 */
const SUMMER_FROM_YEAR = 1996;
const SUMMER_TO_YEAR = 2099;
const HOUR_MS = 3_600_000;
const summerTimes = new Map<number, readonly [number, number]>();

function lastSundayAt1Utc(year: number, month: number): number {
  const lastDay = new Date(Date.UTC(year, month + 1, 0));
  return Date.UTC(year, month, lastDay.getUTCDate() - lastDay.getUTCDay(), 1);
}

function summerTimeOf(year: number): readonly [number, number] {
  let range = summerTimes.get(year);
  if (!range) {
    range = [lastSundayAt1Utc(year, 2), lastSundayAt1Utc(year, 9)];
    summerTimes.set(year, range);
  }
  return range;
}

export function parisTrainingDayId(date: Date): string {
  const time = date.getTime();
  const year = date.getUTCFullYear();
  if (!(year >= SUMMER_FROM_YEAR && year <= SUMMER_TO_YEAR)) {
    return computeTrainingDayId(date);
  }
  const [from, to] = summerTimeOf(year);
  const offset = time >= from && time < to ? 2 * HOUR_MS : HOUR_MS;
  return dayIdFromEpochDays(Math.floor((time + offset) / 86_400_000));
}

function trainingDayIdOf(date: Date): string {
  return parisTrainingDayId(date);
}

export function computeTrainingLoad(
  activities: { load: number | null; date: Date }[],
  refDate: Date = new Date(),
) {
  const refTrainingDayId = formatDate(refDate, 'yyyy-MM-dd');
  const loadByTrainingDay = new Map<string, number>();
  for (const activity of activities) {
    const trainingDayId = trainingDayIdOf(new Date(activity.date));
    loadByTrainingDay.set(
      trainingDayId,
      (loadByTrainingDay.get(trainingDayId) ?? 0) + (activity.load ?? 0),
    );
  }

  const acuteLoad = sumLoadInWindow(loadByTrainingDay, refTrainingDayId, ACUTE_DAYS);
  const dailyLoad = loadByTrainingDay.get(refTrainingDayId) ?? 0;
  const chronicTotalLoad = sumLoadInWindow(loadByTrainingDay, refTrainingDayId, CHRONIC_DAYS);
  const chronicWeeklyAvg = chronicTotalLoad / CHRONIC_WEEKS;

  return buildTrainingLoadResult({
    loadByTrainingDay,
    refTrainingDayId,
    acuteLoad,
    dailyLoad,
    chronicWeeklyAvg,
  });
}

type FatigueDimensionResult = {
  score: number | null;
  status: string;
  available: boolean;
};

/** Complète la dimension charge quand le moteur fatigue n'a pas d'ACWR en features. */
export function enrichFatigueLoadDimension<T extends Record<string, FatigueDimensionResult>>(
  dimensions: T,
  acwr: number,
): T {
  const { load } = dimensions;
  if (!load || load.available || acwr <= 0) {
    return dimensions;
  }

  const score = Math.round(Math.max(Math.min((acwr / 1.5) * 100, 100), 0));
  return {
    ...dimensions,
    load: {
      score,
      available: true,
      status: `ACWR ${acwr.toFixed(2)}`,
    },
  };
}
