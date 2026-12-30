import type { PlanPhase } from '@prisma/client';
import { differenceInCalendarDays, differenceInYears } from 'date-fns';
import {
  sportZoneConflicts,
  zonesWithStrategy,
  type SensitiveZone,
  sameZone,
  type ZoneCondition,
} from '@sharpit/app/lib/physical-health/sensitive-zones';
import type { HealthLimits } from '@sharpit/app/lib/health-grounds/catalog';
import type { GateContext } from '@sharpit/app/lib/plan-gate/types';
import { limitingSignals } from '@sharpit/server/lib/plan-gate/rules/physical-health';
import { clockMinutes } from '@sharpit/app/lib/training-availability/types';
import {
  athleteLevel,
  chronicLoad,
  LEVEL_RULES,
  type AthleteLevel,
  type LevelRules,
} from './coach-knowledge';
import type { EngineProfile } from './week-engine';
import {
  declaredLevel,
  irregularSessionCount,
  runWalkBout,
  swimBout,
  sessionMax as sessionMaxOf,
  type SportHistories,
} from './sport-history';
import type { EnduranceType } from './session-library';

/**
 * What the athlete's settings ask of a week (ADR-202), read once: the sports they want more of
 * or none of, their sensitive zones, their age, the race they aim at, and the hours they can
 * train. Pure: the engine applies it.
 */

export type Sport = 'RUN' | 'BIKE' | 'SWIM' | 'STRENGTH';

export type FocusAsk = {
  more: ReadonlySet<Sport>;
  none: ReadonlySet<Sport>;
  lighter: boolean;
  harder: boolean;
};

const SPORT_WORDS: [Sport, RegExp][] = [
  ['BIKE', /^(velo|velos|bike|bikes|cycling|ride|rides|home ?trainer)$/],
  ['RUN', /^(course|courses|cap|footing|footings|run|runs|running)$/],
  ['SWIM', /^(natation|nage|piscine|swim|swims|swimming)$/],
  ['STRENGTH', /^(renfo|muscu|musculation|strength|gym|weights)$/],
];
const NONE = /\b(pas de|sans|aucune?|zero|no|without|skip)\s+(\p{L}+)/gu;
/** A refusal and the few words it covers, set aside before reading what is asked. */
const NEGATED =
  /\b(pas de|sans|aucune?|zero|no|without|skip)\s+\p{L}+(\s+(?!et\b|and\b)\p{L}+){0,2}/gu;
const MORE = /\b(plus de|davantage de|beaucoup de|more|extra)\s+(\p{L}+)/gu;
const LIGHTER = /\b(legere?|facile|tranquille|repos|recup\w*|allegee?|light|easy|recovery|rest)\b/u;
const HARDER = /\b(intense|intensite|dure|charge|chargee|hard|harder|intensity|quality)\b/u;

const fold = (text: string) =>
  text
    .toLowerCase()
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '');

function sportOf(word: string): Sport | null {
  return SPORT_WORDS.find(([, pattern]) => pattern.test(word))?.[0] ?? null;
}

function sportsAfter(text: string, pattern: RegExp): Set<Sport> {
  const sports = new Set<Sport>();
  for (const match of text.matchAll(pattern)) {
    const sport = sportOf(match[2]);
    if (sport) {
      sports.add(sport);
    }
  }
  return sports;
}

/** The free words of a request, read for the few things a week can do with them. */
export function readFocus(focus: string | null | undefined): FocusAsk {
  const text = fold(focus ?? '');
  const none = sportsAfter(text, NONE);
  // « pas de semaine légère » is not a light week: the negated words are set aside first.
  const rest = text.replace(NEGATED, ' ');
  return {
    more: sportsAfter(rest, MORE),
    none,
    lighter: LIGHTER.test(rest),
    harder: HARDER.test(rest),
  };
}

export type Preferences = {
  focus: FocusAsk;
  zones: SensitiveZone[];
  /** Zones coming back (silent, or eased): loaded by steps, one capped hard session at most. */
  easing: SensitiveZone[];
  /** Zones that hurt too much for any sport that loads them (ADR-242). */
  spared: readonly SensitiveZone[];
  /** Novice to elite, from the load the athlete carries, and what that level is coached at. */
  level: AthleteLevel;
  rules: LevelRules & { longWarmup?: boolean };
  /** Mobility or stretching only: every session is range work, never loaded strength. */
  mobilityOnly: boolean;
  /** Strength only: the sessions rotate legs, upper body and whole body. */
  strengthOnly: boolean;
  /** The Gate's reading of the athlete's conditions: limited or worse holds no intensity. */
  capacity: 'FULL' | 'REDUCED' | 'LIMITED' | 'UNABLE';
  /** Fifty and over: a little less load, and hard sessions three days apart. */
  masters: boolean;
  /** The goal race's phase when nothing else gives one. */
  goalPhase: PlanPhase | null;
  /** How much each sport weighs in the week: the race's sports, the ask, the zones. */
  sportWeight: (sport: Sport) => number;
  /** The sport the race is decided in, for the long and the hard sessions. */
  goalSport: Sport | null;
  /** Every sport the race is made of: none may leave the week, however little it is kept. */
  raceSports: readonly Sport[];
  /** A race long enough to be held under threshold: its last months train that effort. */
  heldRace: boolean;
  /** A single-sport race within sixteen weeks: its sport carries the quality. */
  goalFocused: boolean;
  /** The longest a long session should run, by the race's distance. */
  longCap: (sport: Sport) => number | null;
  venue: EngineProfile['strengthVenue'];
  measured: (sport: Sport) => boolean;
  poolLengthM: number | null;
  bedtimeMin: number | null;
  /** Each sport's history, recorded or declared (ADR-217, ADR-218). */
  histories: SportHistories;
  /** The longest session of a sport its history allows; absent without one. */
  sessionMax: Partial<Record<EnduranceType, number>>;
  /** Sessions the week holds at most when no sport has a rhythm yet; null otherwise. */
  sessionCount: number | null;
  /** A runner who cannot hold twenty minutes runs in bouts of this many minutes (ADR-218). */
  runWalkBout: number | null;
  /** Minutes a swim lasts before a rest, for a swimmer who cannot yet hold twenty (ADR-251). */
  swimBout: number | null;
  /** The pace the athlete runs at when nothing is asked, in s/km. */
  usualPaceSecPerKm: number | null;
};

const PRACTICED_ENDURANCE: Record<EnduranceType, readonly string[]> = {
  RUN: ['run', 'triathlon'],
  BIKE: ['bike', 'triathlon'],
  SWIM: ['swim', 'triathlon'],
};

/** What the athlete's histories set: caps per sport, and a count when nothing has a rhythm. */
function historyRules(histories: SportHistories, practiced: readonly string[]) {
  const types = (Object.keys(PRACTICED_ENDURANCE) as EnduranceType[]).filter((type) =>
    PRACTICED_ENDURANCE[type].some((sport) => practiced.includes(sport)),
  );
  const read = types.flatMap((type) => (histories[type] ? [histories[type]] : []));
  // Every sport of the week read, none with a rhythm: a beginner's or a comeback's week.
  const noRhythm = read.length > 0 && read.length === types.length && read.every((h) => !h.regular);
  const sessionMax: Partial<Record<EnduranceType, number>> = {};
  for (const type of types) {
    const history = histories[type];
    if (history) {
      sessionMax[type] = sessionMaxOf(type, history);
    }
  }
  return {
    sessionMax,
    sessionCount: noRhythm ? irregularSessionCount(read) : null,
    runWalkBout: histories.RUN ? runWalkBout(histories.RUN) : null,
    swimBout: histories.SWIM ? swimBout(histories.SWIM) : null,
  };
}

/** From a half-distance triathlon or a marathon on, the race is run at tempo, not at threshold. */
const HELD_RACE = { runM: 30_000, bikeM: 60_000 };

const GOAL_SPORTS: Record<string, Sport[]> = {
  RUN: ['RUN'],
  TRAIL: ['RUN'],
  BIKE: ['BIKE'],
  SWIM: ['SWIM'],
  TRIATHLON: ['BIKE', 'RUN', 'SWIM'],
  DUATHLON: ['RUN', 'BIKE'],
  SWIMRUN: ['RUN', 'SWIM'],
};

/** Days to the race, read as the phase a macro-plan would give it. */
function phaseToRace(daysToGo: number): PlanPhase {
  if (daysToGo <= 6) {
    return 'RACE';
  }
  if (daysToGo <= 13) {
    return 'TAPER';
  }
  if (daysToGo <= 42) {
    return 'PEAK';
  }
  return daysToGo <= 112 ? 'BUILD' : 'BASE';
}

/** Long-run minutes a race distance asks: a 10 km is not trained like a marathon. */
function runLongCap(metres: number): number {
  if (metres <= 10_000) {
    return 75;
  }
  if (metres <= 21_100) {
    return 110;
  }
  return metres <= 42_200 ? 150 : 180;
}

function bikeLongCap(metres: number): number {
  if (metres <= 40_000) {
    return 120;
  }
  return metres <= 90_000 ? 180 : 300;
}

/**
 * The zones a week reads: what the athlete declared, and the pains the snapshot holds open that
 * they did not declare. A declared zone is the athlete's own word, the latest: the snapshot's copy
 * of it (an inferred severity, no functional impact) does not overrule it (ADR-212).
 */
export function zoneConditionsOf(gate: GateContext): ZoneCondition[] {
  const declared = gate.trainingZones ?? [];
  const inferred = (gate.physicalHealth?.conditions ?? []).filter(
    (condition) =>
      condition.status !== 'RESOLVED' &&
      condition.functionalCapacity !== 'FULL' &&
      !declared.some((zone) => sameZone(zone, condition)),
  );
  return [...declared, ...inferred];
}

/** What the declared health rules out is never offered, whatever the week was asked for (ADR-241). */
function withoutBarredSports(
  focus: FocusAsk,
  limits: HealthLimits,
  spared: readonly SensitiveZone[],
): FocusAsk {
  const barred = (['RUN', 'BIKE', 'SWIM'] as const).filter(
    (sport) =>
      limits.noEndurance ||
      (limits.noRun && sport === 'RUN') ||
      sportZoneConflicts(sport, spared).length > 0,
  );
  return barred.length === 0
    ? focus
    : {
        ...focus,
        none: new Set([...focus.none, ...barred]),
        more: new Set([...focus.more].filter((sport) => !barred.some((out) => out === sport))),
      };
}

const SHORT_SESSION = 45;

function withShortSessions(rules: ReturnType<typeof historyRules>, limits: HealthLimits) {
  if (!limits.shortSessions) {
    return rules;
  }
  const cap = (type: EnduranceType) => Math.min(SHORT_SESSION, rules.sessionMax[type] ?? Infinity);
  return { ...rules, sessionMax: { RUN: cap('RUN'), BIKE: cap('BIKE'), SWIM: cap('SWIM') } };
}

export function readPreferences(input: {
  gate: GateContext;
  start: Date;
  profile?: EngineProfile;
}): Preferences {
  const { gate, start, profile } = input;
  const limits = gate.healthLimits ?? {};
  const signals = gate.physicalHealth
    ? limitingSignals(gate.physicalHealth, gate.trainingZones, gate.now)
    : null;
  const spared = signals?.spared ?? [];
  const focus = withoutBarredSports(readFocus(profile?.focus), limits, spared);
  const figureSport =
    profile?.figureSport && !focus.none.has(profile.figureSport) ? profile.figureSport : null;
  // The zones the athlete declared and the pains the snapshot holds open (ADR-205): a sore foot
  // the athlete never declared still loads every run.
  const conditions = zoneConditionsOf(gate);
  // A zone still hurting is protected; one silent or eased is loaded again by steps (ADR-068,
  // ADR-212): it is not treated as the other.
  const zones = zonesWithStrategy(conditions, ['protect'], gate.now);
  const easing = zonesWithStrategy(conditions, ['progressive'], gate.now);
  const capacity = signals?.aggregateTrainingCapacity ?? 'FULL';
  const goal = profile?.goal ?? null;
  const daysToGo = goal?.date
    ? differenceInCalendarDays(new Date(`${goal.date}T00:00:00`), start)
    : null;
  const raceSports = goal?.discipline ? GOAL_SPORTS[goal.discipline] : [];
  const age = profile?.birthDate ? differenceInYears(start, new Date(profile.birthDate)) : null;
  const sportWeight = (sport: Sport) =>
    (raceSports.includes(sport) && raceSports.length < 3 ? 4 : 1) *
    (focus.more.has(sport) || figureSport === sport ? 3 : 1) *
    (limits.lowImpact && sport === 'RUN' ? 0.2 : 1) *
    (sportZoneConflicts(sport, zones).length > 0
      ? 0.2
      : sportZoneConflicts(sport, easing).length > 0
        ? 0.6
        : 1);
  const level = athleteLevel({
    chronicWeeklyLoad: chronicLoad(gate.dailyTrainingStress, start),
    hasThresholds: gate.athleteProfile?.hasThresholds ?? false,
    wantedIntensity: gate.declaredWeek?.intensity,
    declared: declaredLevel(profile?.background ?? null),
  });
  const practiced = gate.practicedSports as readonly string[];
  const noEndurance = !['run', 'bike', 'swim', 'triathlon'].some((sport) =>
    practiced.includes(sport),
  );
  const histories = profile?.histories ?? {};
  return {
    histories,
    ...withShortSessions(historyRules(histories, practiced), limits),
    usualPaceSecPerKm: histories.RUN?.usualPaceSecPerKm ?? null,
    focus,
    zones,
    easing,
    spared,
    level,
    rules: limits.longWarmup ? { ...LEVEL_RULES[level], longWarmup: true } : LEVEL_RULES[level],
    mobilityOnly: practiced.length > 0 && noEndurance && !practiced.includes('strength'),
    strengthOnly: practiced.length > 0 && noEndurance && practiced.includes('strength'),
    capacity,
    masters: age !== null && age >= 50,
    goalPhase: daysToGo !== null && daysToGo >= 0 ? phaseToRace(daysToGo) : null,
    sportWeight,
    // A figure to reach (a time, an FTP) puts the hard session in its sport, as a race would.
    goalSport: raceSports[0] ?? figureSport,
    raceSports,
    heldRace: (goal?.runM ?? 0) >= HELD_RACE.runM || (goal?.bikeM ?? 0) >= HELD_RACE.bikeM,
    goalFocused: raceSports.length === 1 && daysToGo !== null && daysToGo >= 0 && daysToGo <= 112,
    longCap: (sport) => {
      if (sport === 'RUN' && goal?.runM) {
        return runLongCap(goal.runM);
      }
      return sport === 'BIKE' && goal?.bikeM ? bikeLongCap(goal.bikeM) : null;
    },
    venue: profile?.strengthVenue ?? null,
    measured: (sport) => {
      // No threshold at all (the Gate's reading): hard work stays at an effort felt.
      if (gate.athleteProfile && !gate.athleteProfile.hasThresholds) {
        return false;
      }
      const thresholds = profile?.thresholds;
      if (!thresholds || sport === 'STRENGTH') {
        return true;
      }
      return thresholds[sport.toLowerCase() as 'run' | 'bike' | 'swim'];
    },
    poolLengthM: profile?.defaultPoolLengthM ?? null,
    bedtimeMin: profile?.bedtimeMin ?? null,
  };
}

// ── Hours ─────────────────────────────────────────────────────────────────────

type Interval = { start: number; end: number };

const DEFAULT_DAY: Interval = { start: 6 * 60, end: 21 * 60 };

/** The free stretches of a day: its slots, or its hours, less the athlete's calendar. */
export function freeIntervals(
  gate: GateContext,
  date: string,
  weekday: number,
  holiday = false,
): Interval[] | null {
  const week = gate.declaredWeek;
  // On a public holiday the slots of a working day do not apply; the hours and the calendar do.
  const slots = holiday ? [] : (week?.days?.[`${weekday}` as '0']?.slots ?? []);
  const earliest = clockMinutes(week?.earliestStart);
  const latest = clockMinutes(week?.latestEnd);
  const busy = (gate.busyBlocks ?? [])
    .filter((block) => block.dayKey === date)
    .map((block) => ({ start: clockMinutes(block.start) ?? 0, end: clockMinutes(block.end) ?? 0 }));
  if (slots.length === 0 && earliest === null && latest === null && busy.length === 0) {
    return null;
  }
  const open = (
    slots.length > 0
      ? slots.map((slot) => ({
          start: clockMinutes(slot.start) ?? 0,
          end: clockMinutes(slot.end) ?? 0,
        }))
      : [{ start: earliest ?? DEFAULT_DAY.start, end: latest ?? DEFAULT_DAY.end }]
  ).map((slot) => ({
    start: Math.max(slot.start, earliest ?? 0),
    end: Math.min(slot.end, latest ?? 24 * 60),
  }));
  return busy
    .reduce(
      (free, block) =>
        free.flatMap((slot) =>
          block.end <= slot.start || block.start >= slot.end
            ? [slot]
            : [
                { start: slot.start, end: Math.max(slot.start, block.start) },
                { start: Math.min(slot.end, block.end), end: slot.end },
              ],
        ),
      open,
    )
    .filter((slot) => slot.end - slot.start >= 15);
}

/** The longest session a day's free stretches hold; null when the day sets no hours. */
export function longestFree(intervals: Interval[] | null): number | null {
  return intervals ? Math.max(0, ...intervals.map((slot) => slot.end - slot.start)) : null;
}

const clock = (minutes: number) =>
  `${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`;

/** Two starts this close are the same habit. */
const SAME_HOUR = 60;

/**
 * The start the athlete's past ones gather around, else the first that fits; a hard session ends
 * two hours before bed. An athlete who trains at noon and in the evening keeps both hours.
 */
export function startTimeFor(
  intervals: Interval[] | null,
  minutes: number,
  hard: boolean,
  bedtimeMin: number | null,
  past: readonly number[] = [],
): string | null {
  const day = intervals ?? (hard && bedtimeMin !== null ? [DEFAULT_DAY] : null);
  if (!day) {
    return null;
  }
  const latestEnd = hard && bedtimeMin !== null ? bedtimeMin - 120 : 24 * 60;
  const lastStart = (slot: Interval) => Math.min(slot.end, latestEnd) - minutes;
  const rounded = past.map((start) => Math.round(start / 15) * 15);
  const starts = day
    .filter((slot) => lastStart(slot) >= slot.start)
    .flatMap((slot) => [
      slot.start,
      ...rounded.filter((start) => start > slot.start && start <= lastStart(slot)),
      // Past starts all later than the day allows: as late as it does.
      ...(past.length > 0 ? [Math.max(slot.start, Math.floor(lastStart(slot) / 15) * 15)] : []),
    ]);
  const near = (start: number) =>
    past.filter((other) => Math.abs(other - start) <= SAME_HOUR).length;
  const away = (start: number) =>
    past.reduce((sum, other) => sum + Math.min(SAME_HOUR, Math.abs(other - start)), 0);
  const [best] = starts.sort((a, b) => near(b) - near(a) || away(a) - away(b) || a - b);
  return clock(best ?? day[0].start);
}
