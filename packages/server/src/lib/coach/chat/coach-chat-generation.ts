import {
  refineStrengthInput,
  strengthSessionApproval,
} from '@sharpit/server/lib/coach/chat/tools/coach-tools-strength-guard';
import { stepCountIs, type StopCondition, type ToolSet } from 'ai';
import { COACH_MAX_OUTPUT_TOKENS, coachGatewayOptions } from '@sharpit/server/lib/ai';
import type { CoachRequestScope } from '@sharpit/server/lib/coach/chat/coach-request-scope';

/** The display tools (ADR-111): once one has drawn its card, the answer is complete. */
const DISPLAY_TOOLS: ReadonlySet<string> = new Set([
  'presentWorkout',
  'suggestFollowUps',
  'askQuestions',
  'setMorningLength',
]);
/** Not an answer on their own: the turn goes on until the model has written something. */
const NEEDS_PROSE: ReadonlySet<string> = new Set(['suggestFollowUps', 'setMorningLength']);

/**
 * Stops after a step whose display card was drawn. A refused card (`ok: false`) lets the model
 * read why and try again within the step budget. Follow-ups are not an answer on their own: drawn
 * in the same step as a read tool, before any prose, they ended ~20 % of turns with no text
 * (prod traces, 2026-11-09 → 11-30), so the turn goes on until the model has written something.
 */
export const drewCoachCard: StopCondition<ToolSet> = ({ steps }) => {
  const hasProse = steps.some((step) => (step.text ?? '').trim().length > 0);
  return (steps.at(-1)?.toolResults ?? []).some(
    (result) =>
      DISPLAY_TOOLS.has(result.toolName) &&
      (hasProse || !NEEDS_PROSE.has(result.toolName)) &&
      (result.output as { ok?: unknown } | undefined)?.ok === true,
  );
};

/**
 * How the coach chat calls the model, apart from the model itself and the prompt: shared by the
 * route and the model benchmark, so a benchmark measures what athletes actually get.
 */
export function coachChatGenerationSettings(
  scope: CoachRequestScope,
  { athleteId, isAtGym }: { athleteId: string; isAtGym: boolean },
) {
  const refineStrength = refineStrengthInput(athleteId, isAtGym);
  return {
    experimental_refineToolInput: {
      createPlannedSession: refineStrength,
      updatePlannedSession: refineStrength,
      presentWorkout: refineStrength,
    },
    // Only the tools this question can use: fewer schemas in every step's prompt.
    ...(scope.tools ? { activeTools: [...scope.tools] } : {}),
    // Les actions qui modifient le calendrier / le journal nécessitent la validation de l'athlète.
    // listPlannedSessions (lecture seule) s'exécute automatiquement.
    //
    // Intentionally no `experimental_toolApprovalSecret`: the AI SDK HMAC binds the exact
    // tool input, which would reject athlete edits (grams / meal) on the approval card.
    // Binding is instead: Clerk session → athleteId, plus CoachToolExecution idempotency
    // on (athleteId, toolCallId), with zod revalidation of the edited input before write.
    toolApproval: {
      createPlannedSession: strengthSessionApproval(athleteId),
      createBrickSession: 'user-approval',
      updatePlannedSession: strengthSessionApproval(athleteId),
      deletePlannedSession: 'user-approval',
      setTravelContext: 'user-approval',
      setTrainingConstraint: 'user-approval',
      proposePlaybookAction: 'user-approval',
      upsertCoachMemoryNote: 'user-approval',
      archiveCoachMemoryNote: 'user-approval',
      logFoods: 'user-approval',
    },
    // Keep tool loops short — DeepSeek Flash can otherwise re-call list tools and bloat the SSE.
    stopWhen: [stepCountIs(4), drewCoachCard] as StopCondition<ToolSet>[],
    // No smoothing: a 12 ms pause per word held a long answer back by seconds, on a screen
    // the athlete is waiting on. Clients render the stream as it comes.
    reasoning: scope.reasoning,
    maxOutputTokens: COACH_MAX_OUTPUT_TOKENS.conversational,
    providerOptions: coachGatewayOptions,
  } as const;
}
