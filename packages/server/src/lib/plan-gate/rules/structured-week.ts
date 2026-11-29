import { addDays, startOfWeek } from 'date-fns';
import {
  clockMinutes,
  weekdayLabel,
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

const WEEK_OPTS = { weekStartsOn: 1 as const };

function sessionDate(date: string | Date): Date {
  return typeof date === 'string' ? new Date(`${date}T00:00:00`) : date;
}

function weekKey(date: Date): string {
  return startOfWeek(date, WEEK_OPTS).toISOString().slice(0, 10);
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

function warning(ruleCode: string, rationale: string, evidence: string): RuleFinding {
  return { ruleCode, severity: 'WARNING', rationale, evidenceRefs: ['declaredWeek', evidence] };
}

type DayCheck = {
  readonly week: TrainingAvailability;
  readonly plan: DayPlan | undefined;
  readonly proposal: GateProposal;
  readonly label: string;
};

function hoursFinding({ week, proposal, label }: DayCheck): RuleFinding | null {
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
        `${label} : séance à ${proposal.startTime} hors des horaires déclarés.`,
        'proposal.startTime',
      )
    : null;
}

function lengthFinding({ plan, proposal, label }: DayCheck): RuleFinding | null {
  const tooLong = plan?.length === 'short' && (proposal.durationMin ?? 0) >= LONG_SESSION_MIN;
  return tooLong
    ? warning(
        'AVAILABILITY_LONG_ON_SHORT_DAY',
        `${label} : ${proposal.durationMin} min un jour gardé pour les séances courtes.`,
        'proposal.durationMin',
      )
    : null;
}

function sportFinding({ plan, proposal, label }: DayCheck): RuleFinding | null {
  const preferred = plan?.sports ?? [];
  const sports = sportsOf(proposal.type);
  if (preferred.length === 0 || !sports || sports.some((sport) => preferred.includes(sport))) {
    return null;
  }
  return warning(
    'AVAILABILITY_SPORT_DAY',
    `${label} : ce jour est plutôt pour ${preferred.join(', ')}.`,
    'proposal.type',
  );
}

/** Hours, day length and sports of one proposal against its day. */
function dayFindings(week: TrainingAvailability, proposal: GateProposal): RuleFinding[] {
  const day = sessionDate(proposal.date).getDay() as Weekday;
  const check: DayCheck = {
    week,
    plan: week.days?.[`${day}`],
    proposal,
    label: `${weekdayLabel(day)} ${proposal.date}`,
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
  const byDay = new Map<string, { start: number; end: number }[]>();
  for (const proposal of proposals) {
    const start = clockMinutes(proposal.startTime);
    if (start === null) {
      continue;
    }
    const list = byDay.get(proposal.date) ?? [];
    list.push({ start, end: start + (proposal.durationMin ?? 0) });
    byDay.set(proposal.date, list);
  }
  const findings: RuleFinding[] = [];
  for (const [date, sessions] of byDay) {
    const ordered = [...sessions].sort((a, b) => a.start - b.start);
    for (let index = 1; index < ordered.length; index++) {
      if (ordered[index].start - ordered[index - 1].end < gapMin) {
        findings.push(
          warning(
            'AVAILABILITY_GAP',
            `${date} : deux séances à moins de ${gapMin / 60} h d'écart.`,
            'proposal.startTime',
          ),
        );
        break;
      }
    }
  }
  return findings;
}

/** Weeks the window covers for five days at least: a week it barely touches is not the generator's to fill. */
function judgedWeeks(window: NonNullable<GateContext['planWindow']>): string[] {
  const days = new Map<string, number>();
  for (let offset = 0; offset < window.days; offset++) {
    const key = weekKey(addDays(window.start, offset));
    days.set(key, (days.get(key) ?? 0) + 1);
  }
  return [...days].filter(([, inWindow]) => inWindow >= 5).map(([key]) => key);
}

/** Strength sessions by week: the proposals, and the stored ones they do not replace. */
function strengthByWeek(
  context: GateContext,
  proposals: readonly GateProposal[],
): Map<string, number> {
  const counts = new Map<string, number>();
  const count = (date: Date) => counts.set(weekKey(date), (counts.get(weekKey(date)) ?? 0) + 1);
  const modified = new Set(proposals.map((proposal) => proposal.sessionId).filter(Boolean));
  proposals
    .filter((proposal) => proposal.type === 'STRENGTH')
    .forEach((proposal) => count(sessionDate(proposal.date)));
  context.existingSessions
    .filter((session) => session.type === 'STRENGTH' && !modified.has(session.id))
    .forEach((session) => count(session.date));
  return counts;
}

/** Fewer strength sessions in a judged week than the declared minimum. */
function strengthFindings(context: GateContext, proposals: readonly GateProposal[]): RuleFinding[] {
  const minimum = context.declaredWeek?.minGymStrengthPerWeek ?? 0;
  if (minimum === 0 || !context.planWindow) {
    return [];
  }
  const counts = strengthByWeek(context, proposals);
  return judgedWeeks(context.planWindow)
    .filter((key) => (counts.get(key) ?? 0) < minimum)
    .map((key) =>
      warning(
        'AVAILABILITY_STRENGTH',
        `Semaine du ${key} : ${counts.get(key) ?? 0} séance(s) de force pour ${minimum} voulue(s).`,
        'planWindow',
      ),
    );
}

/**
 * The structured week (ADR-152): warn when a generated week breaks what the athlete declared —
 * hours, a short day given a long session, a day's sports, the gap between two sessions, the
 * strength sessions wanted. Warnings only, as `availabilityMatchRule`: the athlete can keep it.
 */
export const structuredWeekRule: PlanLevelGateRule = (context, proposals) => {
  const week = context.declaredWeek;
  if (!week) {
    return [];
  }
  return [
    ...proposals.flatMap((proposal) => dayFindings(week, proposal)),
    ...gapFindings(context, proposals),
    ...strengthFindings(context, proposals),
  ];
};
