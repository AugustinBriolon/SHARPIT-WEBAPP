import type { RaceDiscipline } from '@prisma/client';
import { structuredRaceFromText } from './goal-race-projection';
import { findRaceFormat } from './race-formats';

export type RaceShape = {
  discipline: RaceDiscipline | null;
  runM: number | null;
  bikeM: number | null;
  swimM: number | null;
};

type GoalOfARace = RaceShape & Parameters<typeof structuredRaceFromText>[0];

/** A race as the engine reads it; one saved before its fields were structured says it in words. */
export function raceOf(goal: GoalOfARace): RaceShape {
  if (goal.discipline) {
    const { discipline, runM, bikeM, swimM } = goal;
    return { discipline, runM, bikeM, swimM };
  }
  const read = structuredRaceFromText(goal);
  const distances = read ? findRaceFormat(read.discipline, read.formatKey)?.distances : null;
  return {
    discipline: read?.discipline ?? null,
    runM: goal.runM ?? distances?.runM ?? null,
    bikeM: goal.bikeM ?? distances?.bikeM ?? null,
    swimM: goal.swimM ?? distances?.swimM ?? null,
  };
}
