import {
  WEEKDAYS_MONDAY_FIRST,
  weekdayLabel,
  type AvailabilitySport,
  type DayPlan,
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
  const { minHoursBetweenSessions: gap, gymAccess, minGymStrengthPerWeek: strength } = availability;
  return [
    hoursLine(availability),
    ...WEEKDAYS_MONDAY_FIRST.map((day) => dayLine(day, availability.days?.[`${day}`])),
    gap ? `Deux séances le même jour : au moins ${gap} h d'écart.` : null,
    gymAccess
      ? 'Salle de sport disponible : le renforcement et la mobilité peuvent utiliser poids et machines.'
      : null,
    strength ? `Au moins ${strength} séance(s) de force à la salle par semaine.` : null,
  ].filter((line): line is string => line !== null);
}
