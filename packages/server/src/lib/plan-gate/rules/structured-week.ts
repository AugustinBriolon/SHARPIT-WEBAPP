import { travelDisciplineLabels } from '@sharpit/app/lib/travel-context/disciplines';
import {
  clockMinutes,
  type AvailabilitySport,
  type DayPlan,
  type TrainingAvailability,
  type Weekday,
} from '@sharpit/app/lib/training-availability/types';
import type { ActivityType } from '@prisma/client';
import type {
  GateContext,
  GateProposal,
  PlanLevelGateRule,
  RuleFinding,
} from '@sharpit/app/lib/plan-gate/types';

/** A session this long or longer is a long one: not for a day kept for short sessions. */
export const LONG_SESSION_MIN = 75;

function sessionDate(date: string | Date): Date {
  return typeof date === 'string' ? new Date(`${date}T00:00:00`) : date;
}

/** The sports a day's preference can name for a session type; null: the day's sports say nothing of it. */
function sportsOf(type: ActivityType): AvailabilitySport[] | null {
  switch (type) {
    case 'RUN':
    case 'BIKE':
    case 'SWIM':
      return [type];
    case 'STRENGTH':
      return ['STRENGTH', 'MOBILITY'];
    default:
      return null;
  }
}

/** Said on the sessions it is about, which is where the athlete can act on it. */
function warning(
  ruleCode: string,
  rationale: string,
  evidence: string,
  proposalIndexes: readonly number[],
): RuleFinding {
  return {
    ruleCode,
    severity: 'WARNING',
    rationale,
    evidenceRefs: ['declaredWeek', evidence],
    proposalIndexes,
  };
}

type DayCheck = {
  readonly week: TrainingAvailability;
  readonly plan: DayPlan | undefined;
  readonly proposal: GateProposal;
  readonly index: number;
};

function hoursFinding({ week, proposal, index }: DayCheck): RuleFinding | null {
  const start = clockMinutes(proposal.startTime);
  if (start === null) {
    return null;
  }
  const end = start + (proposal.durationMin ?? 0);
  const earliest = clockMinutes(week.earliestStart);
  const latest = clockMinutes(week.latestEnd);
  const outside = (earliest !== null && start < earliest) || (latest !== null && end > latest);
  return outside
    ? warning(
        'AVAILABILITY_HOURS',
        `${proposal.startTime} est hors des horaires que tu as déclarés.`,
        'proposal.startTime',
        [index],
      )
    : null;
}

function lengthFinding({ plan, proposal, index }: DayCheck): RuleFinding | null {
  const tooLong = plan?.length === 'short' && (proposal.durationMin ?? 0) >= LONG_SESSION_MIN;
  return tooLong
    ? warning(
        'AVAILABILITY_LONG_ON_SHORT_DAY',
        `${proposal.durationMin} min un jour que tu gardes pour les séances courtes.`,
        'proposal.durationMin',
        [index],
      )
    : null;
}

function sportFinding({ plan, proposal, index }: DayCheck): RuleFinding | null {
  const preferred = plan?.sports ?? [];
  const sports = sportsOf(proposal.type);
  if (preferred.length === 0 || !sports || sports.some((sport) => preferred.includes(sport))) {
    return null;
  }
  return warning(
    'AVAILABILITY_SPORT_DAY',
    `Tu gardes plutôt ce jour pour ${travelDisciplineLabels(preferred).join(', ')}.`,
    'proposal.type',
    [index],
  );
}

/** Hours, day length and sports of one proposal against its day. */
function dayFindings(
  week: TrainingAvailability,
  proposal: GateProposal,
  index: number,
  holidays: readonly string[],
): RuleFinding[] {
  const day = sessionDate(proposal.date).getDay() as Weekday;
  const plan = week.days?.[`${day}`];
  const check: DayCheck = {
    week,
    // A public holiday is not the working day the athlete described (ADR-208): its sports stay,
    // its « short » and its slots do not.
    plan: holidays.includes(proposal.date) && plan ? { sports: plan.sports } : plan,
    proposal,
    index,
  };
  return [hoursFinding(check), lengthFinding(check), sportFinding(check)].filter(
    (finding): finding is RuleFinding => finding !== null,
  );
}

/** Two timed sessions on one day closer than the declared gap. */
function gapFindings(context: GateContext, proposals: readonly GateProposal[]): RuleFinding[] {
  const gapMin = (context.declaredWeek?.minHoursBetweenSessions ?? 0) * 60;
  if (gapMin === 0) {
    return [];
  }
  const byDay = new Map<
    string,
    { start: number; end: number; index: number; brick: string | null }[]
  >();
  for (const [index, proposal] of proposals.entries()) {
    const start = clockMinutes(proposal.startTime);
    if (start === null) {
      continue;
    }
    const list = byDay.get(proposal.date) ?? [];
    list.push({
      start,
      end: start + (proposal.durationMin ?? 0),
      index,
      brick: proposal.brick ?? null,
    });
    byDay.set(proposal.date, list);
  }
  const findings: RuleFinding[] = [];
  for (const sessions of byDay.values()) {
    const ordered = [...sessions].sort((a, b) => a.start - b.start);
    for (let index = 1; index < ordered.length; index++) {
      // The legs of a brick are done back to back: the gap is between sessions, not inside one.
      const sameBrick =
        ordered[index].brick !== null && ordered[index].brick === ordered[index - 1].brick;
      if (!sameBrick && ordered[index].start - ordered[index - 1].end < gapMin) {
        findings.push(
          warning(
            'AVAILABILITY_GAP',
            `Moins de ${gapMin / 60} h après la séance précédente du jour.`,
            'proposal.startTime',
            [ordered[index].index],
          ),
        );
        break;
      }
    }
  }
  return findings;
}

/**
 * The structured week (ADR-152): warn when a generated week breaks what the athlete declared —
 * hours, a short day given a long session, a day's sports, the gap between two sessions. Warnings
 * only, as `availabilityMatchRule`: the athlete can keep it.
 */
export const structuredWeekRule: PlanLevelGateRule = (context, proposals) => {
  const week = context.declaredWeek;
  if (!week) {
    return [];
  }
  return [
    ...proposals.flatMap((proposal, index) =>
      dayFindings(week, proposal, index, context.publicHolidays ?? []),
    ),
    ...gapFindings(context, proposals),
  ];
};
