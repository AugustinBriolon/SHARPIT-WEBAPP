import { applyTravelConstraintsToMacroWeeks } from '@sharpit/app/lib/travel-context/training-constraint';
import type { MacroWeekDraft, StepRace } from '@sharpit/app/lib/training/periodization';
import { raceDemandsFor } from '@sharpit/app/lib/training/periodization/race-demands';
import { prisma } from '@sharpit/db/client';
import { listTravelContexts } from '@sharpit/server/lib/travel-context/service';

/** The season's weeks with the athlete's declared trips taken off them. */
export async function withTrips(
  athleteId: string,
  weeks: MacroWeekDraft[],
): Promise<MacroWeekDraft[]> {
  const trips = await listTravelContexts(prisma, athleteId);
  return applyTravelConstraintsToMacroWeeks(
    weeks,
    trips.map((trip) => ({
      startDate: trip.startDate,
      endDate: trip.endDate,
      label: trip.label,
      trainingConstraint: trip.trainingConstraint,
      allowedDisciplines: trip.allowedDisciplines,
    })),
  );
}

/** Each step race with what it asks of the weeks before it (ADR-226). */
export function withStepDemands(
  races: readonly (StepRace & { id: string })[],
  goals: readonly { id: string; raceFormat: string | null }[],
): StepRace[] {
  return races.map(({ id, ...race }) => ({
    ...race,
    demands: raceDemandsFor(goals.find((goal) => goal.id === id)?.raceFormat),
  }));
}
