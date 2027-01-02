/**
 * The lifecycle of a declared sensitive zone (ADR-068): what training does with it, when
 * to propose closing it, and how often it came back.
 *
 * A declaration used to have one consequence — "never load this" — for as long as it stayed
 * open, and nothing ever proposed to close it: a pain at 0/10 for six weeks still flagged
 * every run. The strategy below grades the consequence by what the athlete says they can do,
 * and the resolution rule turns a run of silent check-ins into a question.
 *
 * Pure: no I/O, no React.
 */

import {
  closingWindowDays,
  relapseWatchDays,
  trendThresholds,
  zoneTissue,
  TISSUE_WINDOWS,
  type EpisodePeak,
} from '@sharpit/app/lib/physical-health/zone-thresholds';

/** What the plan does with a zone. */
export type ZoneStrategy = 'protect' | 'progressive' | 'correct' | 'relapse_watch' | 'none';

/** When a reading's pain was felt, as the athlete said it (ADR-214, ADR-267). */
export type PainMoment = 'WAKING' | 'WARM_UP' | 'DURING' | 'AFTER' | 'REST';

/** What a pain felt at the warm-up or during a session did next (ADR-267). */
export type PainCourse = 'GONE' | 'STAYED' | 'ROSE';

/** The warm-up is part of the session: the model reads its pain as a pain during effort. */
const EFFORT_MOMENTS = new Set<string>(['WARM_UP', 'DURING']);

export type ZoneCheckin = {
  date: Date | string;
  severity: number | null;
  /** Set when the point records a status change; null or absent for a plain follow-up. */
  status?: string | null;
  functionalImpact?: string | null;
  /** Absent on readings given before ADR-214: their moment is read from the clock. */
  moment?: PainMoment | string | null;
};

export type FollowedZone = {
  category: string;
  status: string;
  severity: number | null;
  functionalImpact?: string | null;
  affectsTraining: boolean;
  resolvedAt: Date | string | null;
  checkins?: readonly ZoneCheckin[];
  /** Its words: they name the tissue, which sets its windows (ADR-180). */
  bodyPart?: string | null;
  title?: string | null;
  description?: string | null;
};

/** A reading up to this is "barely there": the light answer of the post-session question. */
export const RESOLUTION_FAINT_SEVERITY = 2;
/**
 * At least this many quiet readings before closing is offered: one NRS reading moves by about
 * 2 points on its own (Childs 2005), so two in a row prove little (ADR-180).
 */
export const RESOLUTION_MIN_CHECKINS = 3;
/**
 * From this severity, a zone is protected whatever its status says. The pain-monitoring model
 * allows up to 5 when the pain is back to baseline the next morning (Thomeé 1997; Silbernagel
 * 2007); the app does not ask the next morning, so it keeps 5 as the line (ADR-180).
 */
export const PROTECT_SEVERITY = 5;

const DAY_MS = 86_400_000;
const CORRECTIVE_CATEGORIES = new Set(['POSTURE', 'MOBILITY']);
const LIMITING_IMPACTS = new Set(['LIMITING', 'STOPPED']);
const FAINT_IMPACTS = new Set(['NONE', 'MILD']);
const EASED_STATUSES = new Set(['MONITORING', 'STABLE', 'IMPROVING']);
const RELAPSE_CATEGORIES = new Set(['PAIN', 'INJURY']);
const IMPACT_ORDER = ['NONE', 'MILD', 'MODERATE', 'LIMITING', 'STOPPED'];

function toTime(value: Date | string): number {
  return value instanceof Date ? value.getTime() : new Date(value).getTime();
}

function isResolved(zone: Pick<FollowedZone, 'status'>): boolean {
  return zone.status.toUpperCase() === 'RESOLVED';
}

/** The episode at its worst, from the zone and every reading it carries. */
export function episodePeak(zone: FollowedZone): EpisodePeak {
  const severities = [
    zone.severity,
    ...(zone.checkins ?? []).map((checkin) => checkin.severity),
  ].filter((value): value is number => value !== null && value !== undefined);
  const impacts = [
    zone.functionalImpact,
    ...(zone.checkins ?? []).map((c) => c.functionalImpact),
  ].filter((value): value is string => Boolean(value) && IMPACT_ORDER.includes(value as string));
  const peakImpact = impacts.reduce<string | null>(
    (worst, impact) =>
      worst === null || IMPACT_ORDER.indexOf(impact) > IMPACT_ORDER.indexOf(worst) ? impact : worst,
    null,
  );
  return { peakSeverity: severities.length > 0 ? Math.max(...severities) : null, peakImpact };
}

/**
 * A pain or an injury closed recently enough to still be guarded against a relapse: a window by
 * tissue (ADR-180), from 42 days for a back to a year for a sprain.
 */
export function resolvedRecently(zone: FollowedZone, now: Date): boolean {
  if (!zone.resolvedAt || !RELAPSE_CATEGORIES.has(zone.category.toUpperCase())) {
    return false;
  }
  const days = relapseWatchDays(zone, episodePeak(zone));
  return now.getTime() - toTime(zone.resolvedAt) <= days * DAY_MS;
}

/** The pain-monitoring model's « acceptable » band: up to this, when it settles overnight. */
export const OVERNIGHT_ACCEPTABLE_SEVERITY = 5;
/** A rise this large from the evening to the next morning is a failed check. */
export const OVERNIGHT_RISE = 2;
const OVERNIGHT_MIN_MS = 8 * 3600 * 1000;
const OVERNIGHT_MAX_MS = 36 * 3600 * 1000;

export type OvernightCheck = 'settled' | 'rose';

/** A session's pain is read against its evening and the next morning from this far apart. */
const MORNING_AFTER_MIN_MS = 4 * 3600 * 1000;

function rated(checkins: readonly ZoneCheckin[] | undefined): ZoneCheckin[] {
  return [...(checkins ?? [])]
    .filter((checkin) => checkin.severity !== null && checkin.severity !== undefined)
    .sort((a, b) => toTime(a.date) - toTime(b.date));
}

function settledOrRose(before: number, after: number): OvernightCheck | null {
  if (after >= before + OVERNIGHT_RISE) {
    return 'rose';
  }
  return after <= before && after <= OVERNIGHT_ACCEPTABLE_SEVERITY ? 'settled' : null;
}

/**
 * The pain-monitoring model's own pair (ADR-214): the latest reading, said « au réveil », against
 * the latest reading said at the warm-up, during or after a session 4 to 36 hours before it.
 */
function morningAfterSession(readings: readonly ZoneCheckin[]): OvernightCheck | null {
  const morning = readings[readings.length - 1];
  if (!morning || morning.moment !== 'WAKING') {
    return null;
  }
  const at = toTime(morning.date);
  const session = [...readings]
    .reverse()
    .find(
      (reading) =>
        (EFFORT_MOMENTS.has(reading.moment ?? '') || reading.moment === 'AFTER') &&
        at - toTime(reading.date) >= MORNING_AFTER_MIN_MS &&
        at - toTime(reading.date) <= OVERNIGHT_MAX_MS,
    );
  return session ? settledOrRose(session.severity ?? 0, morning.severity ?? 0) : null;
}

/**
 * The next-morning check (ADR-181, ADR-214). When the athlete said when they felt it, the latest
 * morning reading is read against the session before it. Readings without a moment keep the
 * clock's rule: the last two, 8 to 36 hours apart.
 */
export function overnightCheck(
  checkins: readonly ZoneCheckin[] | undefined,
): OvernightCheck | null {
  const readings = rated(checkins);
  const [evening, morning] = readings.slice(-2);
  if (morning?.moment || evening?.moment) {
    // Said moments replace the clock: only a morning after a session is such a check.
    return morningAfterSession(readings);
  }
  if (!evening || !morning) {
    return null;
  }
  const gap = toTime(morning.date) - toTime(evening.date);
  if (gap < OVERNIGHT_MIN_MS || gap > OVERNIGHT_MAX_MS) {
    return null;
  }
  return settledOrRose(evening.severity ?? 0, morning.severity ?? 0);
}

/** During a session the model accepts up to 5/10 (Silbernagel 2007); above, the zone is protected. */
export const DURING_EFFORT_CEILING = 5;
/** Pain at rest from this level marks an irritable zone (ADR-214): it is protected. */
export const REST_PAIN_FLAG = 4;
/** A said moment speaks for this long after it was given. */
export const MOMENT_SIGNAL_HOURS = 72;

/**
 * The latest reading, when it was said during a session above the ceiling or at rest at the flag
 * or above, in the last three days: the zone is protected whatever its other readings say.
 */
export function momentAlarm(
  checkins: readonly ZoneCheckin[] | undefined,
  now: Date,
): 'during-effort' | 'at-rest' | null {
  const latest = rated(checkins).at(-1);
  if (!latest || now.getTime() - toTime(latest.date) > MOMENT_SIGNAL_HOURS * 3600 * 1000) {
    return null;
  }
  const severity = latest.severity ?? 0;
  if (EFFORT_MOMENTS.has(latest.moment ?? '') && severity > DURING_EFFORT_CEILING) {
    return 'during-effort';
  }
  if (latest.moment === 'REST' && severity >= REST_PAIN_FLAG) {
    return 'at-rest';
  }
  return null;
}

function isLimiting(zone: FollowedZone): boolean {
  if (zone.functionalImpact && LIMITING_IMPACTS.has(zone.functionalImpact)) {
    return true;
  }
  // A bone stress injury is rehabilitated pain-free (Warden 2014): any pain protects it.
  if (zoneTissue(zone) === 'bone' && (zone.severity ?? 0) > 0) {
    return true;
  }
  const severity = zone.severity ?? 0;
  // Up to 5 is acceptable when it settled overnight (Thomeé 1997; Silbernagel 2007); without
  // that morning answer the app cannot tell, and 5 protects (ADR-181).
  if (severity === PROTECT_SEVERITY && overnightCheck(zone.checkins) === 'settled') {
    return false;
  }
  return severity >= PROTECT_SEVERITY;
}

/**
 * An open symptomatic zone: protected, unless the athlete says it has eased — or its pain, 3 to
 * 5/10, settled overnight (the model's amber band, loaded progressively). A pain that rose
 * overnight is protected whatever else is said.
 */
function symptomaticStrategy(zone: FollowedZone, now: Date): ZoneStrategy {
  const overnight = overnightCheck(zone.checkins);
  if (isLimiting(zone) || overnight === 'rose' || momentAlarm(zone.checkins, now)) {
    return 'protect';
  }
  if (overnight === 'settled') {
    return 'progressive';
  }
  if (EASED_STATUSES.has(zone.status.toUpperCase())) {
    return 'progressive';
  }
  if (zone.severity === 0 || zone.functionalImpact === 'NONE') {
    return 'progressive';
  }
  return 'protect';
}

/**
 * - **protect**: a symptomatic zone that still hurts or limits — never load it directly.
 * - **progressive**: under watch, or open but silent — load it, gradually.
 * - **correct**: posture or mobility — the zone is a target of the work, not a no-go.
 * - **relapse_watch**: a pain or injury closed less than six weeks ago.
 */
export function zoneStrategy(zone: FollowedZone, now: Date): ZoneStrategy {
  if (!zone.affectsTraining) {
    return 'none';
  }
  if (isResolved(zone)) {
    return resolvedRecently(zone, now) ? 'relapse_watch' : 'none';
  }
  if (CORRECTIVE_CATEGORIES.has(zone.category.toUpperCase())) {
    return 'correct';
  }
  return symptomaticStrategy(zone, now);
}

export const ZONE_STRATEGY_LABELS: Record<ZoneStrategy, string> = {
  protect: 'À protéger',
  progressive: 'Reprise progressive',
  correct: 'À corriger',
  relapse_watch: 'Vigilance rechute',
  none: 'Sans effet sur l’entraînement',
};

/** What the strategy means for the athlete's plan, in one sentence. */
export const ZONE_STRATEGY_DETAILS: Record<ZoneStrategy, string> = {
  protect: 'Aucun exercice ne la charge directement : le renfo travaille autour.',
  progressive: 'Elle peut être sollicitée, avec un volume qui remonte par paliers.',
  correct: 'Les séances de renfo et de mobilité la travaillent pour la corriger.',
  relapse_watch: 'Résolue récemment : le plan évite les pics de charge brutaux.',
  none: 'Elle n’entre pas dans la génération des séances.',
};

/** A posture or mobility zone felt at most this, for this long, is kept up rather than corrected. */
export const MAINTENANCE_SEVERITY = 2;
export const MAINTENANCE_QUIET_DAYS = 28;

export function isCorrectiveZone(zone: Pick<FollowedZone, 'category'>): boolean {
  return CORRECTIVE_CATEGORIES.has(zone.category.toUpperCase());
}

/**
 * A posture or mobility zone that has eased (ADR-178): the athlete put it under watch, or its
 * readings stayed at 2/10 or under for four weeks. It is never « healed » on its own — it moves
 * from a target of every session to a weekly reminder, and back at the first reading above.
 */
export function isMaintainedZone(zone: FollowedZone, now: Date): boolean {
  if (!isCorrectiveZone(zone) || isResolved(zone)) {
    return false;
  }
  if (zone.status.toUpperCase() === 'MONITORING') {
    return true;
  }
  return runCovers(
    quietRun(zone.checkins ?? [], MAINTENANCE_SEVERITY),
    MAINTENANCE_QUIET_DAYS,
    now,
  );
}

/** The strategy's words for one zone: a maintained zone keeps `correct` and says « entretien ». */
export function zoneStrategyWords(
  zone: FollowedZone,
  now: Date,
): { label: string; detail: string } {
  const strategy = zoneStrategy(zone, now);
  if (strategy === 'correct' && isMaintainedZone(zone, now)) {
    return {
      label: 'En entretien',
      // Gains are lost within four weeks of stopping (Willy 2001); two or three sessions a week
      // keep them (Rancour 2009) — ADR-180.
      detail: 'Elle va mieux : deux ou trois rappels de mobilité par semaine l’entretiennent.',
    };
  }
  return { label: ZONE_STRATEGY_LABELS[strategy], detail: ZONE_STRATEGY_DETAILS[strategy] };
}

function newestFirst(checkins: readonly ZoneCheckin[]): ZoneCheckin[] {
  return [...checkins].sort((a, b) => toTime(b.date) - toTime(a.date));
}

/** The most recent run of readings at most `ceiling`; points without a severity are skipped, not breaks. */
function quietRun(checkins: readonly ZoneCheckin[], ceiling: number): ZoneCheckin[] {
  const run: ZoneCheckin[] = [];
  for (const checkin of newestFirst(checkins)) {
    if (checkin.severity === null) {
      continue;
    }
    if (checkin.severity > ceiling) {
      break;
    }
    run.push(checkin);
  }
  return run;
}

function runCovers(run: readonly ZoneCheckin[], days: number, now: Date): boolean {
  const oldest = run.at(-1);
  if (run.length < RESOLUTION_MIN_CHECKINS || !oldest) {
    return false;
  }
  return now.getTime() - toTime(oldest.date) >= days * DAY_MS;
}

/**
 * Time to ask whether the zone is behind the athlete (ADR-180): at least three quiet readings —
 * 2/10 or under, 0 for a bone — covering its tissue's window (three weeks for a muscle, six for a
 * tendon or a sprain, longer after a severe episode), on a zone that no longer limits anything.
 * Never closes it on its own — resolving is a declaration.
 */
export function resolutionSuggested(zone: FollowedZone, now: Date): boolean {
  if (isResolved(zone)) {
    return false;
  }
  if (zone.functionalImpact && !FAINT_IMPACTS.has(zone.functionalImpact)) {
    return false;
  }
  const ceiling = TISSUE_WINDOWS[zoneTissue(zone)].quietCeiling;
  const days = closingWindowDays(zone, episodePeak(zone));
  return runCovers(quietRun(zone.checkins ?? [], ceiling), days, now);
}

/**
 * The impact a reading leaves when the athlete gave none: a pain that left during the session held
 * nothing back (ADR-267), and a faint pain no longer carries the « modérée » or « limitante » said
 * weeks ago, which kept the zone protected whatever was answered since. Undefined when the stored
 * impact stands.
 */
export function impactAfterReading(
  current: string | null | undefined,
  severity: number | null | undefined,
  course?: PainCourse | null,
): 'NONE' | 'MILD' | undefined {
  if (course === 'GONE') {
    return 'NONE';
  }
  if (severity === null || severity === undefined || severity > RESOLUTION_FAINT_SEVERITY) {
    return undefined;
  }
  return current && !FAINT_IMPACTS.has(current) ? 'MILD' : undefined;
}

/** How many times a resolved zone was reopened. */
export function recurrenceCount(checkins: readonly ZoneCheckin[]): number {
  const changes = [...checkins]
    .filter((checkin) => checkin.status)
    .sort((a, b) => toTime(a.date) - toTime(b.date));
  let count = 0;
  let previous: string | null = null;
  for (const { status } of changes) {
    if (status === 'ACTIVE' && previous === 'RESOLVED') {
      count += 1;
    }
    previous = status ?? previous;
  }
  return count;
}

export const PAIN_MOMENT_LABELS: Record<PainMoment, string> = {
  WAKING: 'au réveil',
  WARM_UP: 'à l’échauffement',
  DURING: 'pendant l’effort',
  AFTER: 'après la séance',
  REST: 'au repos',
};

export const PAIN_COURSE_LABELS: Record<PainCourse, string> = {
  GONE: 'partie ensuite',
  STAYED: 'restée ensuite',
  ROSE: 'montée ensuite',
};

export const FUNCTIONAL_IMPACT_LABELS: Record<string, string> = {
  NONE: 'Aucune gêne',
  MILD: 'Gêne légère',
  MODERATE: 'Gêne modérée',
  LIMITING: 'Limite l’entraînement',
  STOPPED: 'Empêche de s’entraîner',
};

/** The words a status change carries on the timeline; reopening a resolved zone is a relapse. */
export function statusChangeLabel(status: string, previous: string | null): string {
  if (status === 'RESOLVED') {
    return 'Résolue';
  }
  if (status === 'MONITORING') {
    return 'Passée sous surveillance';
  }
  return previous === 'RESOLVED' ? 'Rechute' : 'Remise en cours';
}

/** Readings the trend fits, newest first: older ones describe a different phase of the zone. */
export const TREND_READINGS = 5;

export type ZoneTrend = 'improving' | 'worsening' | 'stable';

export const ZONE_TREND_LABELS: Record<ZoneTrend, string> = {
  improving: 'en amélioration',
  worsening: 'en aggravation',
  stable: 'stable',
};

/**
 * The direction of the last readings, newest first, from a least-squares slope over up to five
 * of them (by reading order, the dates being irregular). The last two alone flipped on one bad
 * morning: 3, 4, 3, 4 read « en aggravation » every other day. What counts as a change is the
 * athlete's own (ADR-180, `trendThresholds`): their noise and 30 % of where they started, never
 * under 1.5 points to worsen nor 2 to improve. Null below two readings.
 */
export function zoneSeverityTrend(
  checkins: readonly Pick<ZoneCheckin, 'severity'>[],
): ZoneTrend | null {
  const all = checkins
    .map((checkin) => checkin.severity)
    .filter((severity): severity is number => severity !== null && severity !== undefined);
  const readings = all.slice(0, TREND_READINGS).reverse();
  if (readings.length < 2) {
    return null;
  }
  const n = readings.length;
  const meanX = (n - 1) / 2;
  const meanY = readings.reduce((sum, value) => sum + value, 0) / n;
  let covariance = 0;
  let variance = 0;
  readings.forEach((value, x) => {
    covariance += (x - meanX) * (value - meanY);
    variance += (x - meanX) ** 2;
  });
  const change = (covariance / variance) * (n - 1);
  const thresholds = trendThresholds([...all].reverse());
  if (change >= thresholds.worsen) {
    return 'worsening';
  }
  return change <= -thresholds.improve ? 'improving' : 'stable';
}
