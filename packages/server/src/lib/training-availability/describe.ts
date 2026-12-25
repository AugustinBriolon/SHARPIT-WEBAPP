import {
  WEEKDAYS_MONDAY_FIRST,
  weekdayLabel,
  type AvailabilitySport,
  type DayPlan,
  type SprintChoice,
  type TrainingAvailability,
  type Weekday,
} from '@sharpit/app/lib/training-availability/types';

const SPORT_LABELS_FR: Record<AvailabilitySport, string> = {
  RUN: 'course',
  BIKE: 'vélo',
  SWIM: 'natation',
  STRENGTH: 'renforcement',
  MOBILITY: 'mobilité',
};

/** What the plan writes by itself (ADR-234): the coach explains it, and never adds sprints of its own. */
const SPRINT_LINES: Record<SprintChoice, string> = {
  strides:
    'Vitesse : l’athlète a demandé des lignes droites en fin de footing. Le plan les place ; n’ajoute pas de sprints.',
  hills:
    'Vitesse : l’athlète a demandé des sprints courts en côte, après quelques séances de lignes droites. Le plan les place à la place d’une séance dure ; n’en ajoute jamais.',
};

function hoursLine({ earliestStart, latestEnd }: TrainingAvailability): string | null {
  if (earliestStart && latestEnd) {
    return `Horaires : aucune séance avant ${earliestStart} ni après ${latestEnd}.`;
  }
  if (earliestStart) {
    return `Horaires : aucune séance avant ${earliestStart}.`;
  }
  if (latestEnd) {
    return `Horaires : aucune séance après ${latestEnd}.`;
  }
  return null;
}

const LENGTH_WORDS: Record<NonNullable<DayPlan['length']>, string> = {
  long: 'jour pour les séances longues (sortie longue, enchaînement, séance double)',
  short: 'séances courtes seulement',
};

function dayLine(day: Weekday, plan: DayPlan | undefined): string | null {
  if (!plan) {
    return null;
  }
  const parts = [
    plan.slots?.length
      ? `créneaux ${plan.slots.map((slot) => `${slot.start}–${slot.end}`).join(', ')}`
      : null,
    plan.length ? LENGTH_WORDS[plan.length] : null,
    plan.sports?.length
      ? `plutôt ${plan.sports.map((sport) => SPORT_LABELS_FR[sport]).join(', ')}`
      : null,
  ].filter((part): part is string => part !== null);
  return parts.length > 0 ? `${weekdayLabel(day)} : ${parts.join(' ; ')}.` : null;
}

/**
 * The structured week in the coach's French (ADR-152), one line a rule: what the generator must
 * respect and the Gate checks. Empty when the athlete declared days only.
 */
export function describeStructuredWeek(availability: TrainingAvailability): string[] {
  const gap = availability.minHoursBetweenSessions;
  return [
    hoursLine(availability),
    availability.sprints ? SPRINT_LINES[availability.sprints] : null,
    ...WEEKDAYS_MONDAY_FIRST.map((day) => dayLine(day, availability.days?.[`${day}`])),
    gap ? `Deux séances le même jour : au moins ${gap} h d'écart.` : null,
  ].filter((line): line is string => line !== null);
}
