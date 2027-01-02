import {
  DEFAULT_CORE_PRACTICED_SPORTS,
  type PracticedSportId,
} from '@sharpit/app/lib/practiced-sports';
import { buildContextCoachTools } from './coach-tools-context';
import { buildEveningCoachTools } from './coach-tools-evening';
import { buildFoodLogCoachTools } from './coach-tools-food-log';
import { buildMemoryCoachTools } from './coach-tools-memory';
import { buildMorningCoachTools } from './coach-tools-morning';
import { buildPlaybookCoachTools } from './coach-tools-playbook';
import { buildPresentCoachTools } from './coach-tools-present';
import { buildQueryCoachTools } from './coach-tools-query';
import { buildSessionCoachTools } from './coach-tools-sessions';
import { coachTypeEnumForSports, travelDisciplineEnumForSports } from './coach-tools-shared';
import { withCoachToolExecution } from './coach-tool-execution';

/** The tools that write the athlete's plan, context or food log: run one at a time within an answer. */
const COACH_WRITE_TOOLS: ReadonlySet<string> = new Set([
  'createPlannedSession',
  'createBrickSession',
  'updatePlannedSession',
  'deletePlannedSession',
  'setTravelContext',
  'setTrainingConstraint',
  'proposePlaybookAction',
  'upsertCoachMemoryNote',
  'archiveCoachMemoryNote',
  'logFoods',
  'setEveningStretch',
]);

/**
 * Tous s'exécutent côté serveur et renvoient un résumé compact.
 * `practicedSports` narrows create/update/travel proposal enums (proposals only).
 */
export function createCoachTools(
  athleteId: string,
  options?: {
    practicedSports?: readonly PracticedSportId[];
    /** Only a talk opened on the morning's proposal has a card to set (ADR-249). */
    setsMorningLength?: boolean;
  },
) {
  const practicedSports = options?.practicedSports ?? [...DEFAULT_CORE_PRACTICED_SPORTS];
  const proposalTypeEnum = coachTypeEnumForSports(practicedSports);
  const proposalTravelEnum = travelDisciplineEnumForSports(practicedSports);

  return withCoachToolExecution(
    {
      ...buildQueryCoachTools(athleteId),
      ...buildSessionCoachTools(athleteId, practicedSports, proposalTypeEnum),
      ...buildContextCoachTools(athleteId, proposalTravelEnum),
      ...buildPlaybookCoachTools(athleteId),
      ...buildMemoryCoachTools(athleteId),
      ...buildFoodLogCoachTools(athleteId),
      ...buildEveningCoachTools(athleteId),
      // Typed as always there: a set of tools of two shapes is refused by the AI SDK.
      ...((options?.setsMorningLength ? buildMorningCoachTools(athleteId) : {}) as ReturnType<
        typeof buildMorningCoachTools
      >),
      ...buildPresentCoachTools(athleteId, practicedSports, proposalTypeEnum),
    },
    COACH_WRITE_TOOLS,
  );
}
