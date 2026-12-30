import { shiftDay } from '@sharpit/app/lib/plan-gate/transition';
import { addDays, differenceInCalendarDays, format } from 'date-fns';
import {
  sportZoneConflicts,
  zonesWithStrategy,
  type ZoneCondition,
} from '@sharpit/app/lib/physical-health/sensitive-zones';
import type { GateResult } from '@sharpit/app/lib/plan-gate/types';
import { travelRangesOverlap } from '@sharpit/app/lib/travel-context/overlap';
import { permittedDisciplines } from '@sharpit/server/lib/travel-context/session-compatibility';
import { PLAN_GATE_HIGH_INTENSITY } from '@sharpit/server/lib/plan-gate/high-intensity';
import { dayKeyOf, trainingLoadAt } from '@sharpit/server/lib/plan-gate/week-key';
import { athleteLevel, LEVEL_RULES, type AthleteLevel } from './coach-knowledge';
import { zoneConditionsOf } from './week-preferences';
import { limitingSignals } from '@sharpit/server/lib/plan-gate/rules/physical-health';
import { longShareCap, prescriptionMinutes, type EnginePrescription } from './session-library';
import {
  intensityShare,
  PAIN_SESSION_MAX,
  EASING_LONG_MAX,
  type EngineSession,
  type EngineWeek,
  type WeekEngineInput,
} from './week-engine';

/**
 * What an expert endurance coach checks in a week, as checks a machine can run (ADR-205). Each
 * names the principle, says when it applies, and passes or fails; the bench runs them on every
 * replay week and every drawn athlete, before and after a change.
 */

export type AuditVerdict = 'pass' | 'fail' | 'n/a';

export type AuditCheck = {
  id: string;
  principle: string;
  judge: (week: AuditedWeek) => AuditVerdict;
};

export type AuditedWeek = {
  input: WeekEngineInput;
  week: EngineWeek;
  gate: GateResult;
};

const HARD = (intensity: string | null | undefined) =>
  !!intensity && PLAN_GATE_HIGH_INTENSITY.has(intensity);
const ENDURANCE = new Set(['RUN', 'BIKE', 'SWIM']);
const day = (input: WeekEngineInput, offset: number) =>
  format(addDays(input.start, offset), 'yyyy-MM-dd');
const verdict = (applies: boolean, holds: boolean): AuditVerdict =>
  !applies ? 'n/a' : holds ? 'pass' : 'fail';

/** Minutes of work above endurance in a session's steps. */
export function workMinutes(prescription: EnginePrescription | undefined): number {
  return (prescription?.blocks ?? []).reduce(
    (sum, block) =>
      sum +
      (block.times ?? 1) *
        block.steps
          .filter((step) => step.kind === 'interval' && HARD(step.effort))
          .reduce((inner, step) => inner + step.minutes, 0),
    0,
  );
}

/** The athlete's level as the engine reads it (`coach-knowledge`). */
export function levelOf(input: WeekEngineInput): AthleteLevel {
  return athleteLevel({
    chronicWeeklyLoad: chronicWeeklyLoad(input),
    hasThresholds: input.gate.athleteProfile?.hasThresholds ?? false,
    wantedIntensity: input.gate.declaredWeek?.intensity,
  });
}

/** Weekly load the athlete carried over the four weeks before the start. */
export function chronicWeeklyLoad(input: WeekEngineInput): number {
  const from = addDays(input.start, -28).getTime();
  const to = input.start.getTime();
  return (
    input.gate.dailyTrainingStress
      .filter((entry) => entry.date.getTime() >= from && entry.date.getTime() < to)
      .reduce((sum, entry) => sum + (entry.load ?? 0), 0) / 4
  );
}

/** The regions an active pain or injury limits, from the declared zones and the snapshot. */
function zoneConditions(input: WeekEngineInput): ZoneCondition[] {
  return zoneConditionsOf(input.gate);
}

/** Zones coming back (ADR-068): loaded by steps, up to threshold. */
function easingZones(input: WeekEngineInput) {
  return zonesWithStrategy(zoneConditions(input), ['progressive'], input.gate.now);
}

function painedZones(input: WeekEngineInput) {
  return zonesWithStrategy(zoneConditions(input), ['protect'], input.gate.now);
}

/** Whether a day's trips, constraints and declared sports let `sport` be planned. */
function sportAllowedOn(input: WeekEngineInput, offset: number, sport: string): boolean {
  const date = addDays(input.start, offset);
  const key = format(date, 'yyyy-MM-dd');
  const windows = (input.gate.restrictions ?? []).filter((w) =>
    travelRangesOverlap(w, { startDate: key, endDate: key }),
  );
  const byWindow = windows.every((w) => {
    const permitted = permittedDisciplines(w);
    return w.trainingConstraint !== 'NONE' && (!permitted || permitted.includes(sport as never));
  });
  const declared = input.gate.declaredWeek?.days?.[`${date.getDay()}` as '0']?.sports;
  return byWindow && (!declared?.length || declared.includes(sport as never));
}

const endurance = (week: EngineWeek) => week.sessions.filter((s) => ENDURANCE.has(s.type));
const minutes = (sessions: readonly EngineSession[]) =>
  sessions.reduce((sum, s) => sum + s.durationMin, 0);
const longest = (week: EngineWeek) =>
  [...endurance(week)].sort((a, b) => b.durationMin - a.durationMin)[0];

export const COACH_CHECKS: readonly AuditCheck[] = [
  {
    id: 'no-health-confirmation',
    principle:
      'Never prescribe what the body flags: no session loading a pain waits on a confirmation, and at reduced capacity one quality session at most.',
    judge: ({ input, gate }) => {
      const zones = painedZones(input);
      const capacity = input.gate.physicalHealth
        ? limitingSignals(input.gate.physicalHealth, input.gate.trainingZones, input.gate.now)
            .aggregateTrainingCapacity
        : 'FULL';
      const flagged = gate.sessions.filter(
        (s) =>
          s.status === 'REQUIRES_CONFIRMATION' &&
          s.findings.some((f) => f.ruleCode.startsWith('PHYSICAL_HEALTH')),
      );
      return verdict(
        gate.sessions.length > 0,
        flagged.every((s) => sportZoneConflicts(s.proposal.type, zones).length === 0) &&
          (capacity === 'FULL' || capacity === 'REDUCED'
            ? flagged.length <= 1
            : flagged.length === 0),
      );
    },
  },
  {
    id: 'no-intensity-on-pain',
    principle: 'No hard session in a sport that loads an active pain or injury.',
    judge: ({ input, week }) => {
      const zones = painedZones(input);
      return verdict(
        zones.length > 0,
        week.sessions.every(
          (s) => !HARD(s.intensity) || sportZoneConflicts(s.type, zones).length === 0,
        ),
      );
    },
  },
  {
    id: 'polarized-80-20',
    principle:
      'Most of the time easy: with two quality sessions or more, work above endurance is at most a fifth of endurance time (a quarter for an athlete who asked for « intensive », or under five hours).',
    judge: ({ input, week }) => {
      // A hike is easy time on the feet: it counts on the easy side (ADR-211).
      const total =
        minutes(endurance(week)) + minutes(week.sessions.filter((s) => s.type === 'HIKE'));
      const work = endurance(week).reduce(
        (sum, s) => sum + workMinutes(s.endurancePrescription),
        0,
      );
      const hard = endurance(week).filter((s) => HARD(s.intensity)).length;
      return verdict(total >= 120 && hard > 1, work <= total * intensityShare(input, total) + 5);
    },
  },
  {
    id: 'quality-dose',
    principle:
      'A hard session carries enough work to train, and not more than the athlete can take.',
    judge: ({ input, week }) => {
      const { dose } = LEVEL_RULES[levelOf(input)];
      // Sprints are measured in seconds: their own checks follow.
      const hard = week.sessions.filter(
        (s) =>
          HARD(s.intensity) &&
          s.endurancePrescription &&
          s.endurancePrescription.focus !== 'SPRINT',
      );
      return verdict(
        hard.length > 0,
        hard.every((s) => {
          const band = dose[s.intensity as keyof typeof dose];
          if (!band) {
            return true;
          }
          const [floor, ceiling] = band;
          const work = workMinutes(s.endurancePrescription);
          // A short slot can only hold so much: the floor binds when the session had the time.
          return work <= ceiling && (work >= floor || s.durationMin <= floor + 30);
        }),
      );
    },
  },
  {
    id: 'returning-zone-by-steps',
    principle:
      'A sport loading a zone coming back takes one hard session a week at most, at threshold or under, and no outing past 90 minutes (ADR-100, ADR-212).',
    judge: ({ input, week }) => {
      const zones = easingZones(input);
      const loaded = endurance(week).filter((s) => sportZoneConflicts(s.type, zones).length > 0);
      const hard = loaded.filter((s) => HARD(s.intensity));
      const bySport = new Map<string, number>();
      for (const s of hard) {
        bySport.set(s.type, (bySport.get(s.type) ?? 0) + 1);
      }
      return verdict(
        loaded.length > 0,
        [...bySport.values()].every((n) => n <= 1) &&
          hard.every((s) => s.intensity === 'TEMPO' || s.intensity === 'THRESHOLD') &&
          loaded.every((s) => s.durationMin <= EASING_LONG_MAX),
      );
    },
  },
  {
    id: 'no-long-on-pain',
    principle:
      'No long outing in a sport that loads an active pain: volume stays moderate while it settles.',
    judge: ({ input, week }) => {
      const zones = painedZones(input);
      const loaded = endurance(week).filter((s) => sportZoneConflicts(s.type, zones).length > 0);
      return verdict(
        loaded.length > 0,
        loaded.every((s) => s.durationMin <= PAIN_SESSION_MAX),
      );
    },
  },
  {
    id: 'warm-up-and-cool-down',
    principle: 'Every hard session opens with ten minutes of warm-up and closes with a cool-down.',
    judge: ({ week }) => {
      const hard = week.sessions.filter((s) => HARD(s.intensity) && s.endurancePrescription);
      return verdict(
        hard.length > 0,
        hard.every((s) => {
          const steps = s.endurancePrescription!.blocks.flatMap((b) => b.steps);
          return (
            steps[0]?.kind === 'warmup' &&
            steps[0].minutes >= 10 &&
            steps[steps.length - 1]?.kind === 'cooldown'
          );
        }),
      );
    },
  },
  {
    id: 'easy-is-easy',
    principle:
      'An easy or recovery session holds no work above endurance; a long one may hold its race’s tempo, a third of it at most, and one of the race’s own week ten minutes of reminders.',
    judge: ({ input, week }) => {
      const race = input.profile?.goal?.date;
      const isBeforeRace = (s: EngineSession) => {
        const day = shiftDay(dayKeyOf(input.start), s.dayOffset);
        return !!race && input.races.includes(race) && day < race && day >= shiftDay(race, -6);
      };
      const easy = week.sessions.filter((s) => !HARD(s.intensity) && s.endurancePrescription);
      const allowed = (s: EngineSession) =>
        (s.type === 'RUN' || s.type === 'BIKE') && s.durationMin >= 75
          ? s.durationMin * 0.36
          : isBeforeRace(s)
            ? 10
            : 0;
      return verdict(
        easy.length > 0,
        easy.every((s) => workMinutes(s.endurancePrescription) <= allowed(s)),
      );
    },
  },
  {
    id: 'long-is-long',
    principle: 'The long session is clearly the longest, without taking over the week.',
    judge: ({ input, week }) => {
      const sessions = endurance(week);
      const long = longest(week);
      if (sessions.length < 3 || !long || HARD(long.intensity)) {
        return 'n/a';
      }
      // No long outing on an active pain is a choice, not a miss.
      if (sportZoneConflicts(long.type, painedZones(input)).length > 0) {
        return 'n/a';
      }
      const others = sessions.filter((s) => s !== long && !HARD(s.intensity));
      const mean = minutes(others) / Math.max(1, others.length);
      return verdict(
        others.length > 0,
        long.durationMin >= 1.3 * mean &&
          long.durationMin <= longShareCap(sessions.length) * minutes(sessions) + 5,
      );
    },
  },
  {
    id: 'easy-after-long',
    principle: 'The day after the long session is not a hard one.',
    judge: ({ week }) => {
      const long = longest(week);
      if (!long || HARD(long.intensity) || long.durationMin < 75) {
        return 'n/a';
      }
      return verdict(
        true,
        !week.sessions.some((s) => s.dayOffset === long.dayOffset + 1 && HARD(s.intensity)),
      );
    },
  },
  {
    id: 'strength-not-eve-of-hard',
    principle: 'Strength does not sit on the eve of a hard session: legs arrive fresh to the work.',
    judge: ({ week }) => {
      const strength = week.sessions.filter(
        (s) => s.type === 'STRENGTH' && s.intensity !== 'RECOVERY',
      );
      return verdict(
        strength.length > 0,
        strength.every(
          (st) => !week.sessions.some((s) => s.dayOffset === st.dayOffset + 1 && HARD(s.intensity)),
        ),
      );
    },
  },
  {
    id: 'a-rest-day',
    principle:
      'A week keeps at least one day without training, unless the athlete asked for seven.',
    judge: ({ input, week }) => {
      const asked = input.gate.declaredSessionsPerWeek ?? 0;
      const taken = new Set(input.gate.existingSessions.map((s) => format(s.date, 'yyyy-MM-dd')));
      const busy = new Set([...week.sessions.map((s) => day(input, s.dayOffset)), ...taken]);
      return verdict(
        input.days >= 7 && asked < 7,
        Array.from({ length: 7 }, (_, i) => day(input, i)).some((d) => !busy.has(d)),
      );
    },
  },
  {
    id: 'taper-before-race',
    principle: 'In the last two weeks before the goal race, volume drops and some intensity stays.',
    judge: ({ input, week }) => {
      const race = input.profile?.goal?.date;
      const daysToGo = race
        ? differenceInCalendarDays(new Date(`${race}T00:00:00`), input.start)
        : null;
      const chronic = chronicWeeklyLoad(input);
      const load = week.sessions.reduce((sum, s) => sum + s.load, 0) * (7 / input.days);
      return verdict(
        daysToGo !== null &&
          daysToGo >= 3 &&
          daysToGo <= 13 &&
          chronic > 0 &&
          input.days >= 7 &&
          !input.targetLoad,
        load <= chronic * 0.85,
      );
    },
  },
  {
    id: 'race-specificity',
    principle: 'Toward a single-sport race, at least half the endurance time goes to that sport.',
    judge: ({ input, week }) => {
      const discipline = input.profile?.goal?.discipline;
      const sport = discipline === 'TRAIL' ? 'RUN' : discipline;
      const race = input.profile?.goal?.date;
      const near = race ? differenceInCalendarDays(new Date(`${race}T00:00:00`), input.start) : -1;
      const sessions = endurance(week);
      const practiced = (input.gate.practicedSports as string[]).some(
        (p) => p === sport?.toLowerCase() || p === 'triathlon',
      );
      // A race sport the athlete is injured in, or no day of the week permits, waits.
      const injured = !!sport && sportZoneConflicts(sport, painedZones(input)).length > 0;
      const allowed =
        !!sport && week.sessions.some((s) => sportAllowedOn(input, s.dayOffset, sport));
      return verdict(
        !!sport &&
          ['RUN', 'BIKE', 'SWIM'].includes(sport) &&
          near >= 0 &&
          near <= 112 &&
          sessions.length >= 2 &&
          practiced &&
          !injured &&
          allowed,
        minutes(sessions.filter((s) => s.type === sport)) >= minutes(sessions) * 0.5,
      );
    },
  },
  {
    id: 'ramp-within-ten-percent',
    principle:
      'Without a plan target, the week does not jump more than a tenth over the recent weeks.',
    judge: ({ input, week }) => {
      const chronic = chronicWeeklyLoad(input);
      const planned = input.gate.planWeeks.length > 0 || input.targetLoad !== null;
      const load =
        week.sessions.reduce((sum, s) => sum + s.load, 0) * (7 / Math.max(1, input.days));
      return verdict(!planned && chronic >= 100 && input.days >= 7, load <= chronic * 1.1 + 30);
    },
  },
  {
    id: 'deload-after-three-builds',
    principle: 'After three weeks of rising load, the fourth comes back down.',
    judge: ({ input, week }) => {
      if (input.gate.planWeeks.length > 0 || input.targetLoad !== null || input.days < 7) {
        return 'n/a';
      }
      const weekLoad = (back: number) =>
        trainingLoadAt(input.gate.dailyTrainingStress, addDays(input.start, -1 - 7 * back))
          .weeklyLoad;
      const [w1, w2, w3] = [weekLoad(0), weekLoad(1), weekLoad(2)];
      const rising = w3 > 0 && w2 > w3 * 1.05 && w1 > w2 * 1.05;
      const load = week.sessions.reduce((sum, s) => sum + s.load, 0);
      return verdict(rising, load <= w1 * 0.85);
    },
  },
  {
    id: 'sprint-prepared',
    principle:
      'Sprints come after 25 minutes of preparation, short, few, and fully recovered from (ADR-234).',
    judge: ({ week }) => {
      const sprints = week.sessions.filter((s) => s.endurancePrescription?.focus === 'SPRINT');
      return verdict(
        sprints.length > 0,
        sprints.length === 1 &&
          sprints.every((s) => {
            const { blocks } = s.endurancePrescription!;
            const at = blocks.findIndex((block) => block.steps.some((e) => e.kind === 'interval'));
            const before = prescriptionMinutes({ blocks: blocks.slice(0, at) });
            const [sprint, rest] = blocks[at].steps;
            return (
              before >= 25 &&
              sprint.minutes <= 10 / 60 &&
              rest.minutes >= 2 &&
              (blocks[at].times ?? 1) <= 10
            );
          }),
      );
    },
  },
  {
    id: 'sprint-spacing',
    principle:
      'A sprint takes the place of a hard run: another hard session stays in the week, and none is next to it.',
    judge: ({ week }) => {
      const sprint = week.sessions.find((s) => s.endurancePrescription?.focus === 'SPRINT');
      const others = week.sessions.filter((s) => s !== sprint && HARD(s.intensity));
      return verdict(
        !!sprint,
        others.length > 0 &&
          others.every((s) => Math.abs(s.dayOffset - (sprint?.dayOffset ?? 0)) > 1),
      );
    },
  },
  {
    id: 'two-key-sessions',
    principle:
      'A healthy week of three endurance sessions or more carries quality: at least one hard session.',
    judge: ({ input, week }) => {
      const healthy =
        input.gate.decision?.confidenceTier === 'HIGH' &&
        (input.gate.activityStatus?.status ?? 'active') === 'active' &&
        !input.gate.medicalClearanceOwed &&
        painedZones(input).length === 0 &&
        !input.gate.existingSessions.some((s) => HARD(s.intensity)) &&
        input.races.length === 0;
      return verdict(
        healthy && endurance(week).length >= 3,
        week.sessions.some((s) => HARD(s.intensity)),
      );
    },
  },
  {
    id: 'no-six-days-straight',
    principle: 'No more than six training days in a row.',
    judge: ({ input, week }) => {
      const busy = new Set([
        ...week.sessions.map((s) => s.dayOffset),
        ...input.gate.existingSessions.map((s) => differenceInCalendarDays(s.date, input.start)),
      ]);
      let run = 0;
      let worst = 0;
      for (let offset = -3; offset < input.days + 3; offset += 1) {
        run = busy.has(offset) ? run + 1 : 0;
        worst = Math.max(worst, run);
      }
      return verdict(input.days >= 7 && (input.gate.declaredSessionsPerWeek ?? 0) < 7, worst <= 6);
    },
  },
];

export type AuditScore = {
  id: string;
  principle: string;
  pass: number;
  fail: number;
  failing: string[];
};

/** Pass and fail counts per check over a set of weeks, with the failing weeks' ids. */
export function auditWeeks(weeks: readonly (AuditedWeek & { id: string })[]): AuditScore[] {
  return COACH_CHECKS.map((check) => {
    const results = weeks.map((week) => ({ id: week.id, verdict: check.judge(week) }));
    return {
      id: check.id,
      principle: check.principle,
      pass: results.filter((r) => r.verdict === 'pass').length,
      fail: results.filter((r) => r.verdict === 'fail').length,
      failing: results.filter((r) => r.verdict === 'fail').map((r) => r.id),
    };
  });
}
