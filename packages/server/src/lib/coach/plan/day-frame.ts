import { addDays, format } from 'date-fns';
import { fr } from 'date-fns/locale';
import { athleteText } from '@sharpit/server/lib/ai/athlete-text';
import type { ActivityStatusStore } from '@sharpit/app/lib/health/activity-status';
import type { GateRestriction } from '@sharpit/app/lib/plan-gate/types';
import {
  travelDisciplineLabels,
  type TravelDiscipline,
} from '@sharpit/app/lib/travel-context/disciplines';
import { travelRangesOverlap } from '@sharpit/app/lib/travel-context/overlap';
import type { TrainingAvailability, Weekday } from '@sharpit/app/lib/training-availability/types';
import { permittedDisciplines } from '@sharpit/server/lib/travel-context/session-compatibility';

type DayFrameInput = {
  start: Date;
  days: number;
  restrictions: readonly GateRestriction[];
  availability: TrainingAvailability | undefined;
  activityStatus: ActivityStatusStore;
  upcoming: readonly { dateIso: string; type: string }[];
  races: readonly { title: string; date: Date | string }[];
  /** What the athlete typed for this week. */
  focus?: string;
};

function dayKey(date: Date | string): string {
  return typeof date === 'string' ? date.slice(0, 10) : format(date, 'yyyy-MM-dd');
}

function windowName(window: GateRestriction): string {
  return athleteText(window.label?.trim() || window.locationLabel?.trim() || 'période déclarée');
}

/** What the windows over a day leave: closed, or the sports every one of them lets through. */
function windowRules(windows: readonly GateRestriction[]): string[] {
  if (windows.length === 0) {
    return [];
  }
  const names = windows.map(windowName).join(', ');
  if (windows.some((window) => window.trainingConstraint === 'NONE')) {
    return [`AUCUNE SÉANCE (${names})`];
  }
  const sports = windows.reduce<readonly TravelDiscipline[] | null>((kept, window) => {
    const permitted = permittedDisciplines(window);
    return permitted && kept
      ? kept.filter((sport) => permitted.includes(sport))
      : (permitted ?? kept);
  }, null);
  if (sports?.length === 0) {
    return [`AUCUNE SÉANCE (${names})`];
  }
  return [
    sports
      ? `UNIQUEMENT ${travelDisciplineLabels(sports).join(', ')}, tout autre sport est interdit (${names})`
      : names,
    ...(windows.some((window) => window.trainingConstraint === 'REDUCED')
      ? ['allégé : court et facile, aucune séance dure']
      : []),
  ];
}

function statusRules(store: ActivityStatusStore, day: string): string[] {
  const until = store.retention.kind === 'until_date' ? store.retention.untilDate : null;
  if (store.status === 'active' || (until !== null && day > until)) {
    return [];
  }
  return until !== null && store.status !== 'injured'
    ? ['AUCUNE SÉANCE (statut déclaré)']
    : ['aucune séance dure (statut déclaré)'];
}

function habitRules(availability: TrainingAvailability | undefined, date: Date): string[] {
  if (!availability) {
    return [];
  }
  const weekday = date.getDay() as Weekday;
  const plan = availability.days?.[`${weekday}`];
  return [
    availability.availableWeekdays.length > 0 && !availability.availableWeekdays.includes(weekday)
      ? 'jour non déclaré libre, à laisser vide'
      : null,
    plan?.length === 'short' ? 'séances courtes' : null,
    plan?.length === 'long' ? 'jour pour une séance longue' : null,
    plan?.sports?.length ? `plutôt ${travelDisciplineLabels(plan.sports).join(', ')}` : null,
  ].filter((rule): rule is string => rule !== null);
}

/**
 * The week as the athlete declared it, a line a day (ADR-199). The same facts are elsewhere in the
 * prompt as date ranges; a model that writes `dayOffset` had to work out which days they cover,
 * and planned a ride into a trip without a bike. Here each offset carries its own rule. The Gate
 * holds the same ones after it.
 */
export function formatDayFrame(input: DayFrameInput): string {
  const lines = Array.from({ length: input.days }, (_, offset) => {
    const date = addDays(input.start, offset);
    const day = dayKey(date);
    const windows = input.restrictions.filter((window) =>
      travelRangesOverlap(window, { startDate: day, endDate: day }),
    );
    const planned = input.upcoming.filter((session) => session.dateIso === day);
    const race = input.races.find((entry) => dayKey(entry.date) === day);
    const rules = [
      ...windowRules(windows),
      ...statusRules(input.activityStatus, day),
      ...(race ? [`jour de course (${athleteText(race.title)}) : rien d'autre ce jour-là`] : []),
      ...(planned.length > 0
        ? [`déjà prévu : ${planned.map((session) => session.type).join(', ')}`]
        : []),
      ...habitRules(input.availability, date),
    ];
    return `- dayOffset ${offset} · ${format(date, 'EEEE d MMMM', { locale: fr })} : ${rules.join(' ; ') || 'libre'}`;
  });
  // Last and beside the days: at the top of the prompt, « Week-end libre » lost to the usual days.
  const asked = input.focus
    ? `\nDemande de l'athlète pour ces jours, à appliquer à la lettre, avant les habitudes et le nombre de séances souhaité : ${athleteText(input.focus)}`
    : '';
  return `\n\n## Cadre jour par jour (impératif, prime sur tout le reste)\n${lines.join('\n')}${asked}`;
}
