import { addDays, format } from 'date-fns';
import { describe, expect, it } from 'vitest';
import { exerciseLoadProfile } from '@sharpit/app/lib/physical-health/exercise-load-profile';
import {
  exerciseZoneConflict,
  sensitiveZonesFrom,
} from '@sharpit/app/lib/physical-health/sensitive-zones';
import { longestOn, shiftDay, transitionOn } from '@sharpit/app/lib/plan-gate/transition';
import type { GateContext, GateProposal } from '@sharpit/app/lib/plan-gate/types';
import { travelRangesOverlap } from '@sharpit/app/lib/travel-context/overlap';
import { coachPlanSchema } from '@sharpit/app/lib/validators/coach';
import { evaluatePlan } from '@sharpit/server/lib/plan-gate/evaluate-plan';
import { PLAN_GATE_HIGH_INTENSITY } from '@sharpit/server/lib/plan-gate/high-intensity';
import { permittedDisciplines } from '@sharpit/server/lib/travel-context/session-compatibility';
import {
  auditMobilitySession,
  auditStrengthPrescription,
} from '@sharpit/server/lib/planned-session/strength/strength-session-template';
import { prescriptionMinutes } from './session-library';
import { buildWeek, intensityShare, trimmedStress } from './week-engine';
import { workMinutes } from './coach-audit';
import { drawWeek, type Drawn } from './week-engine.properties.fixtures';
import { freeIntervals } from './week-preferences';

/**
 * Properties of every generated week (ADR-203). A seeded generator draws athletes across the
 * whole space the engine reads — sports, days, slots, calendars, trips, status, races, plans,
 * load histories, readings, zones, profile and free words — and each property below must hold on
 * every one. Each names the bug or decision it keeps from coming back.
 */

const WEEKS = Number(process.env.PROPERTY_WEEKS ?? 2000);

const HARD = (intensity: string | null | undefined) =>
  !!intensity && PLAN_GATE_HIGH_INTENSITY.has(intensity);

function built(drawn: Drawn) {
  const { input } = drawn;
  const week = buildWeek(input);
  const dateOf = (offset: number) => format(addDays(input.start, offset), 'yyyy-MM-dd');
  const proposals: GateProposal[] = week.sessions.map((s) => ({
    sessionId: null,
    action: 'ADD',
    date: dateOf(s.dayOffset),
    startTime: s.startTime,
    type: s.type,
    intensity: s.intensity,
    durationMin: s.durationMin,
    load: s.load,
    title: s.title,
    rationale: s.rationale,
    strengthPrescription: s.strengthPrescription ?? null,
    endurancePrescription: s.endurancePrescription ?? null,
  }));
  const gate = evaluatePlan(
    { ...input.gate, planWindow: { start: input.start, days: input.days } },
    proposals,
  );
  return { week, proposals, gate, dateOf };
}

const DRAWN = Array.from({ length: WEEKS }, (_, i) => drawWeek(i + 1));
const BUILT = DRAWN.map((drawn) => ({ drawn, ...built(drawn) }));

/** Every drawn week the property fails on, by seed, for a counterexample to replay. */
function counterexamples(check: (b: (typeof BUILT)[number]) => boolean): number[] {
  return BUILT.filter((b) => !check(b)).map((b) => b.drawn.seed);
}

const windowsOn = (gate: GateContext, day: string) =>
  (gate.restrictions ?? []).filter((w) => travelRangesOverlap(w, { startDate: day, endDate: day }));

describe(`every generated week (${WEEKS} drawn athletes)`, () => {
  it('ADR-201 · carries no session the Gate rejects', () => {
    expect(
      counterexamples(({ gate }) => gate.sessions.every((s) => s.status !== 'REJECTED')),
    ).toEqual([]);
  });

  it('8584b307 · keeps every declared window: no session on a closed day, no sport it forbids', () => {
    expect(
      counterexamples(({ drawn, proposals }) =>
        proposals.every((p) =>
          windowsOn(drawn.input.gate, p.date).every((w) => {
            if (w.trainingConstraint === 'NONE') {
              return false;
            }
            const permitted = permittedDisciplines(w);
            if (!permitted) {
              return true;
            }
            if (permitted.includes(p.type as never)) {
              return true;
            }
            const mobility = p.strengthPrescription?.sets.every((set) => set.intent === 'MOBILITY');
            return p.type === 'STRENGTH' && permitted.includes('MOBILITY') && !!mobility;
          }),
        ),
      ),
    ).toEqual([]);
  });

  it('8584b307 · keeps the declared status: nothing while sick until a date, nothing hard while held', () => {
    expect(
      counterexamples(({ drawn, proposals }) => {
        const status = drawn.input.gate.activityStatus;
        if (!status || status.status === 'active') {
          return true;
        }
        return proposals.every((p) => {
          if (status.untilDate && p.date > status.untilDate) {
            return true;
          }
          return status.untilDate && status.status !== 'injured' ? false : !HARD(p.intensity);
        });
      }),
    ).toEqual([]);
  });

  it('ADR-250 · holds nothing hard, nothing long and no early run after a race or an illness', () => {
    expect(
      counterexamples(({ drawn, proposals }) =>
        proposals.every((p) => {
          const window = transitionOn(drawn.input.gate.transitions, p.date);
          return (
            !window ||
            (!HARD(p.intensity) &&
              !(window.noRun && p.type === 'RUN') &&
              (p.durationMin ?? 0) <= longestOn(window, p.type))
          );
        }),
      ),
    ).toEqual([]);
  });

  it('8584b307 · keeps the declared weekdays', () => {
    expect(
      counterexamples(({ drawn, week }) => {
        const declared = drawn.input.gate.declaredWeekdays ?? [];
        return (
          declared.length === 0 ||
          week.sessions.every((s) =>
            declared.includes(addDays(drawn.input.start, s.dayOffset).getDay()),
          )
        );
      }),
    ).toEqual([]);
  });

  it('never plans a past day, a race day, a planned day, or more than a brick or a double on one day', () => {
    expect(
      counterexamples(({ drawn, proposals }) => {
        const { gate, races } = drawn.input;
        const today = format(gate.now, 'yyyy-MM-dd');
        const planned = new Set(gate.existingSessions.map((s) => format(s.date, 'yyyy-MM-dd')));
        const dates = proposals.map((p) => p.date);
        // Two sessions on a day are a brick's legs or a hard-day double: never three, never
        // two hard ones (ADR-208).
        const byDay = new Map<string, typeof proposals>();
        for (const p of proposals) {
          byDay.set(p.date, [...(byDay.get(p.date) ?? []), p]);
        }
        const days = [...byDay.values()];
        return (
          days.every(
            (day) => day.length <= 2 && day.filter((p) => HARD(p.intensity)).length <= 1,
          ) && dates.every((d) => d >= today && !races.includes(d) && !planned.has(d))
        );
      }),
    ).toEqual([]);
  });

  it('f776e7d5 · dates every session inside the window asked', () => {
    expect(
      counterexamples(({ drawn, week }) =>
        week.sessions.every((s) => s.dayOffset >= 0 && s.dayOffset < drawn.input.days),
      ),
    ).toEqual([]);
  });

  it('4288f0b1 · writes no rest day as a session', () => {
    expect(
      counterexamples(({ week }) =>
        week.sessions.every(
          (s) =>
            // The ten minutes run off the bike on the eve of a race are half of one session.
            s.durationMin >= (s.brick ? 10 : 15) && s.load > 0 && !/repos|rest\b/i.test(s.title),
        ),
      ),
    ).toEqual([]);
  });

  it('0a556d54 · gives every endurance session the steps that make its length', () => {
    expect(
      counterexamples(({ week }) =>
        week.sessions.every(
          (s) =>
            !s.endurancePrescription ||
            prescriptionMinutes(s.endurancePrescription) === s.durationMin,
        ),
      ),
    ).toEqual([]);
  });

  it('27669d70 · fills a strength slot, and makes mobility range work, not a warm-up', () => {
    expect(
      counterexamples(({ week }) =>
        week.sessions.every((s) => {
          if (!s.strengthPrescription) {
            return true;
          }
          const mobility = auditMobilitySession(s.strengthPrescription.sets);
          if (mobility) {
            return !mobility.isWarmupOnly;
          }
          const audit = auditStrengthPrescription({
            durationMin: s.durationMin,
            prescription: s.strengthPrescription,
          });
          return !audit || audit.verdict === 'ok';
        }),
      ),
    ).toEqual([]);
  });

  it('never puts a proposed hard session beside another, nor more than three in a week', () => {
    expect(
      counterexamples(({ drawn, proposals }) => {
        const day = (d: string) => Math.round(new Date(`${d}T12:00:00Z`).getTime() / 864e5);
        const proposed = proposals.filter((p) => HARD(p.intensity)).map((p) => day(p.date));
        const planned = drawn.input.gate.existingSessions
          .filter((s) => HARD(s.intensity))
          .map((s) => day(format(s.date, 'yyyy-MM-dd')));
        return (
          proposed.length <= 3 &&
          proposed.every((d) =>
            [...proposed, ...planned].every((o) => o === d || Math.abs(o - d) >= 2),
          )
        );
      }),
    ).toEqual([]);
  });

  it('never puts a hard session the day after a race', () => {
    expect(
      counterexamples(({ drawn, proposals }) =>
        proposals.every(
          (p) =>
            !HARD(p.intensity) ||
            !drawn.input.races.includes(
              format(addDays(new Date(`${p.date}T00:00:00`), -1), 'yyyy-MM-dd'),
            ),
        ),
      ),
    ).toEqual([]);
  });

  it('b880cfeb · stays within the load the Gate tolerates, or holds two sessions at most', () => {
    expect(
      counterexamples(({ drawn, proposals, gate }) => {
        const { goal } = drawn.input.profile ?? {};
        const over = gate.planLevelFindings.some((f) => f.ruleCode === 'WEEKLY_LOAD_EXCEEDED');
        // Over only when shortening and dropping could not help: two sessions left at most.
        // The race's own week keeps a short session of each of its sports all the same (ADR-250).
        const race = goal?.date && drawn.input.races.includes(goal.date) ? goal.date : null;
        const others = proposals.filter(
          (p) => !race || p.date > race || p.date < shiftDay(race, -6),
        );
        return !over || others.length <= 2;
      }),
    ).toEqual([]);
  });

  it('399ae097 · f2353c3c · keeps intensity where nothing withholds it', () => {
    expect(
      counterexamples(({ drawn, week }) => {
        const { gate, profile, races } = drawn.input;
        const free =
          gate.decision?.confidenceTier === 'HIGH' &&
          gate.fatigueTrainingCapacity !== 'REST_ONLY' &&
          !gate.medicalClearanceOwed &&
          (gate.activityStatus?.status ?? 'active') === 'active' &&
          !gate.trainingZones &&
          !(gate.physicalHealth?.conditions ?? []).some((c) => c.status !== 'RESOLVED') &&
          !gate.existingSessions.some((s) => HARD(s.intensity)) &&
          (gate.restrictions ?? []).length === 0 &&
          races.length === 0 &&
          week.sessions.filter((s) => s.type !== 'STRENGTH').length >= 3 &&
          !/légère|light/.test(profile?.focus ?? '');
        return !free || week.sessions.some((s) => HARD(s.intensity));
      }),
    ).toEqual([]);
  });

  it('83b9eaf6 · never writes the athlete’s own words into a title, a reason or the summary', () => {
    expect(
      counterexamples(({ drawn, week }) => {
        const focus = drawn.input.profile?.focus;
        const texts = [week.summary, ...week.sessions.flatMap((s) => [s.title, s.rationale])];
        return !focus || texts.every((t) => !t.includes(focus));
      }),
    ).toEqual([]);
  });

  it('f04eff5b · writes no dash the copy rules strip', () => {
    expect(
      counterexamples(({ week }) =>
        [week.summary, ...week.sessions.flatMap((s) => [s.title, s.rationale])].every(
          (t) => !/[—–]/.test(t),
        ),
      ),
    ).toEqual([]);
  });

  it('reads « recovery the day after a hard session » only after one', () => {
    expect(
      counterexamples(({ week }) =>
        week.sessions.every(
          (s) =>
            !/lendemain|day after a hard/.test(s.rationale) ||
            week.sessions.some((o) => o.dayOffset === s.dayOffset - 1 && HARD(o.intensity)),
        ),
      ),
    ).toEqual([]);
  });

  it('starts each session inside the day’s free stretches', () => {
    expect(
      counterexamples(({ drawn, week }) =>
        week.sessions.every((s) => {
          const date = addDays(drawn.input.start, s.dayOffset);
          const free = freeIntervals(drawn.input.gate, format(date, 'yyyy-MM-dd'), date.getDay());
          if (!free || s.startTime === null) {
            return !free || s.startTime !== null;
          }
          const at = Number(s.startTime.slice(0, 2)) * 60 + Number(s.startTime.slice(3, 5));
          return free.some((slot) => at >= slot.start && at < slot.end);
        }),
      ),
    ).toEqual([]);
  });

  it('plans only practiced sports, and none the athlete refused', () => {
    expect(
      counterexamples(({ drawn, week }) => {
        const sports = drawn.input.gate.practicedSports as string[];
        const tri = sports.includes('triathlon');
        const refused = /pas de natation/.test(drawn.input.profile?.focus ?? '') ? ['SWIM'] : [];
        const refusedStrength = /no strength/.test(drawn.input.profile?.focus ?? '');
        return week.sessions.every(
          (s) =>
            !refused.includes(s.type) &&
            (s.type === 'STRENGTH'
              ? !refusedStrength || s.intensity === 'RECOVERY'
              : sports.length === 0 || tri || sports.includes(s.type.toLowerCase())),
        );
      }),
    ).toEqual([]);
  });

  it('names each exercise of a strength session once, and lifts nothing in the week of a race', () => {
    expect(
      counterexamples(({ drawn, week }) =>
        week.sessions.every((s) => {
          const sets = s.strengthPrescription?.sets ?? [];
          const strengthOnly = !week.sessions.some((other) => other.type !== 'STRENGTH');
          return (
            new Set(sets.map((set) => set.exercise)).size === sets.length &&
            (drawn.input.phase !== 'RACE' ||
              strengthOnly ||
              sets.every((set) => set.intent === 'MOBILITY'))
          );
        }),
      ),
    ).toEqual([]);
  });

  it('loads no protected zone in a strength session', () => {
    expect(
      counterexamples(({ drawn, week }) => {
        const zones = sensitiveZonesFrom(drawn.input.gate.trainingZones, drawn.input.gate.now);
        return week.sessions.every((s) =>
          (s.strengthPrescription?.sets ?? []).every(
            (set) => exerciseZoneConflict(exerciseLoadProfile(set), zones) === null,
          ),
        );
      }),
    ).toEqual([]);
  });

  it('stores every week in the shape the app reads', () => {
    expect(
      counterexamples(
        ({ week }) =>
          week.sessions.length === 0 ||
          coachPlanSchema.safeParse({
            summary: week.summary,
            sessions: week.sessions.map((s) => ({ ...s, description: '', routines: null })),
          }).success,
      ),
    ).toEqual([]);
  });

  it('is the same week for the same athlete', () => {
    expect(
      counterexamples(
        ({ drawn, week }) => JSON.stringify(buildWeek(drawn.input)) === JSON.stringify(week),
      ),
    ).toEqual([]);
  });

  it('holds intensity back for the day’s verdict on that day only', () => {
    expect(
      counterexamples(({ drawn, week }) => {
        const today = drawn.input.gate.trainingDayId;
        const hardAway = (w: typeof week) =>
          w.sessions.filter(
            (s) =>
              HARD(s.intensity) &&
              format(addDays(drawn.input.start, s.dayOffset), 'yyyy-MM-dd') !== today,
          ).length;
        const confident = buildWeek({
          ...drawn.input,
          gate: {
            ...drawn.input.gate,
            decision: drawn.input.gate.decision && {
              ...drawn.input.gate.decision,
              overallVerdict: 'TRAIN_HARD',
            },
          },
        });
        // A cautious verdict may move today's hard session to another day; it never takes one away,
        // unless the week it leaves cannot carry another under 80/20 (ADR-205).
        if (hardAway(week) >= hardAway(confident)) {
          return true;
        }
        const endurance = week.sessions.filter((s) => s.type !== 'STRENGTH');
        const total = endurance.reduce((sum, s) => sum + s.durationMin, 0);
        const work = endurance.reduce((sum, s) => sum + workMinutes(s.endurancePrescription), 0);
        const smallest = Math.min(
          ...confident.sessions
            .filter((s) => HARD(s.intensity))
            .map((s) => workMinutes(s.endurancePrescription)),
        );
        return work + smallest > total * intensityShare(drawn.input, total);
      }),
    ).toEqual([]);
  });

  it('judges a trimmed history as the whole one (ADR-203)', () => {
    expect(
      counterexamples(({ drawn, proposals }) => {
        const { gate, start, days } = drawn.input;
        const window = { start, days };
        const full = evaluatePlan({ ...gate, planWindow: window }, proposals);
        const trimmed = evaluatePlan(
          {
            ...gate,
            planWindow: window,
            dailyTrainingStress: trimmedStress(gate.dailyTrainingStress, start, days),
          },
          proposals,
        );
        return JSON.stringify(full) === JSON.stringify(trimmed);
      }),
    ).toEqual([]);
  });
});
