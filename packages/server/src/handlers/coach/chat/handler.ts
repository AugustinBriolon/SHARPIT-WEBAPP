import {
  consumeStream,
  convertToModelMessages,
  createUIMessageStream,
  createUIMessageStreamResponse,
  InvalidToolInputError,
  NoSuchToolError,
  ToolCallRepairError,
  streamText,
  toUIMessageStream,
  type FinishReason,
  type TextStreamPart,
  type ToolSet,
  type UIMessage,
  type UIMessageStreamWriter,
} from 'ai';
import { after, NextResponse } from 'next/server';
import {
  COACH_EMPTY_ANSWER_RETRY_MODEL,
  COACH_MODEL,
  isCoachConfigured,
} from '@sharpit/server/lib/ai';
import type { buildCoachContext } from '@sharpit/server/lib/coach/context/coach-context';
import { createCoachTools } from '@sharpit/server/lib/coach/chat/tools/coach-tools';
import { getCurrentAthleteId } from '@sharpit/server/lib/auth/current-athlete';
import { recordAiUsage } from '@sharpit/server/lib/ai/usage';
import {
  RETRY_AFTER_HEADER,
  aiBudgetResponseBody,
  ensureFreeAiBudget,
  withAiBudgetWarningHeader,
} from '@sharpit/server/lib/access/ai-budget';
import { requirePro } from '@sharpit/server/lib/access/require-pro';
import { requireAiProcessingConsent } from '@sharpit/server/lib/privacy/consent-store';
import {
  checkRateLimit,
  checkRateLimits,
  rateLimitJsonResponse,
  rateLimiters,
} from '@sharpit/server/lib/rate-limit';
import { resolveCoachDiscussServerContext } from '@sharpit/server/lib/coach/chat/discuss/coach-discuss-server-context';
import {
  startCoachChatTiming,
  type CoachChatTiming,
} from '@sharpit/server/lib/coach/chat/coach-chat-timing';
import {
  describeCoachChatError,
  describeCoachChatOutcome,
  type CoachChatOutcome,
} from '@sharpit/server/lib/coach/chat/coach-chat-outcome';
import { withCoachTrace } from '@sharpit/server/lib/ai/coach-trace';
import {
  coachTurnOutcome,
  coachTurnTraceRecord,
  coachTurnFromMessages,
  saveCoachTurnTrace,
  type CoachTurnOutcome,
} from '@sharpit/server/lib/coach/chat/coach-turn-trace';
import { lastCoachDiscussMetadata } from '@sharpit/server/lib/coach/chat/discuss/coach-discuss-metadata-parse';
import {
  classifyCoachIntent,
  coachRequestScope,
  isPlanningThread,
  lastUserText,
  withoutTool,
  type CoachRequestScope,
  type CoachToolName,
} from '@sharpit/server/lib/coach/chat/coach-request-scope';
import { buildCoachSystemPrompt } from '@sharpit/server/lib/coach/chat/coach-system-prompt';
import {
  COACH_OFF_SCOPE_REPLY,
  isPromptOverride,
} from '@sharpit/server/lib/coach/chat/coach-scope-guard';
import { currentLocale } from '@sharpit/server/lib/locale/locale-context';
import { englishCopy } from '@sharpit/server/lib/locale/translate-copy';
import { createCodeBlockFilter } from '@sharpit/server/lib/coach/chat/coach-answer-text';
import { saysGym } from '@sharpit/server/lib/coach/chat/tools/coach-tools-strength-guard';
import { coachChatGenerationSettings } from '@sharpit/server/lib/coach/chat/coach-chat-generation';
import { hasPhoto } from '@sharpit/server/lib/coach/chat/coach-chat-photos';
import {
  COACH_MEAL_PART,
  COACH_NO_MEAL_ON_PHOTO_REPLY,
  isMealThread,
  mealPartAsText,
  mealPhotoInstructions,
  mealPhotoQuestion,
  mealPhotoScope,
  readMealPhoto,
} from '@sharpit/server/lib/coach/chat/coach-meal-photo';
import type { DescribedMeal } from '@sharpit/server/lib/nutrition/food-log/described-meal';
import {
  COACH_DATA_CARD_PART,
  type CoachDataCardPart,
} from '@sharpit/app/lib/coach/chat/cards/coach-data-cards';
import { layCoachCard } from '@sharpit/server/lib/coach/chat/widgets/coach-widget-cards';
import {
  COACH_CARD_TOOLS,
  laidCardAsText,
  laidCardNote,
  withLaidCardNote,
} from '@sharpit/server/lib/coach/chat/widgets/coach-widget-note';
import { planCoachWidget } from '@sharpit/server/lib/coach/chat/widgets/coach-widget-plan';
import { readCoachChatHistory } from '@sharpit/server/lib/coach/chat/coach-chat-history';
import { getConversation, saveConversationMessages } from '@sharpit/server/lib/coach/conversations';
import { inboxSafeHistory } from '@sharpit/server/lib/coach/chat/coach-inbox-history';
import {
  canOutliveTheRequest,
  markTurnEnded,
  markTurnRunning,
  turnStopSignal,
} from '@sharpit/server/lib/coach/chat/coach-turn-registry';

/** What the athlete reads when the answer breaks mid-stream. */
export const COACH_STREAM_ERROR_COPY =
  "Le coach n'a pas pu terminer sa réponse. Réessaie dans un instant.";

/** What a proposal card reads when the model's call could not be run (bad input, unknown tool). */
export const COACH_TOOL_CALL_ERROR_COPY =
  "Cette action n'a pas pu être préparée par le coach. Redemande-la autrement.";

/**
 * The words for an error inside the stream. A tool call the model got wrong fails one card, not
 * the answer, so it does not say the answer broke. Errors a tool throws never get here: they come
 * back as `{ ok: false }` (`withCoachToolExecution`).
 */
export function coachStreamErrorCopy(error: unknown): string {
  const toolCallError =
    InvalidToolInputError.isInstance(error) ||
    NoSuchToolError.isInstance(error) ||
    ToolCallRepairError.isInstance(error);
  return toolCallError ? COACH_TOOL_CALL_ERROR_COPY : COACH_STREAM_ERROR_COPY;
}

/** What the athlete reads when the conversation asked for is not theirs, or no longer exists. */
export const COACH_CONVERSATION_NOT_FOUND_COPY =
  'Cette conversation est introuvable. Ouvre une nouvelle conversation.';

/** What the athlete reads when the conversation sent is past what one request may carry. */
export const COACH_THREAD_TOO_LARGE_COPY =
  'Cette conversation est trop longue pour le coach. Ouvre une nouvelle conversation.';

/** What the athlete reads when the conversation sent is malformed. */
export const COACH_UNREADABLE_HISTORY_COPY =
  'Cette conversation ne peut pas être relue par le coach. Ouvre une nouvelle conversation.';

const HISTORY_ERRORS = {
  'not-found': { error: COACH_CONVERSATION_NOT_FOUND_COPY, status: 404 },
  'too-large': { error: COACH_THREAD_TOO_LARGE_COPY, status: 413 },
  malformed: { error: COACH_UNREADABLE_HISTORY_COPY, status: 400 },
} as const;

function historyErrorResponse(reason: keyof typeof HISTORY_ERRORS): Response {
  const { error, status } = HISTORY_ERRORS[reason];
  return NextResponse.json({ error }, { status });
}

/** What the athlete reads once the day's photos are spent: the question still goes without one. */
export const COACH_PHOTO_CAP_COPY =
  "Tu as atteint la limite de photos pour aujourd'hui. Pose ta question sans photo.";

type BudgetWarning = Awaited<ReturnType<typeof ensureFreeAiBudget>>['warning'];

/**
 * Consent, Pro (ADR-097), rate limit and AI budget, answered in that order before any model work. The three
 * reads run at once: sequential, they cost ~840 ms of the athlete's wait. A refused consent still
 * spends one rate-limit token, which is harmless: without consent there is no coach to spam.
 * The daily photo cap is read last and only for a turn that carries one, so a turn refused for
 * another reason never spends a photo.
 */
async function guardCoachChat(
  athleteId: string,
  withPhoto: boolean,
): Promise<{ blocked: Response } | { budgetWarning: BudgetWarning }> {
  const [aiBlocked, proBlocked, rateLimit, budget] = await Promise.all([
    requireAiProcessingConsent(athleteId),
    requirePro(athleteId),
    checkRateLimits([rateLimiters.coachChatBurst, rateLimiters.coachChat], athleteId, {
      failClosed: true,
    }),
    ensureFreeAiBudget(athleteId),
  ]);
  if (aiBlocked) {
    return { blocked: aiBlocked };
  }
  if (proBlocked) {
    return { blocked: proBlocked };
  }
  if (!rateLimit.ok) {
    const limited = rateLimitJsonResponse(rateLimit);
    return { blocked: NextResponse.json(limited.body, { status: limited.status }) };
  }
  if (!budget.allowed) {
    return {
      blocked: NextResponse.json(aiBudgetResponseBody(budget.retryAfterSeconds!, budget.isPro), {
        status: 402,
        headers: { [RETRY_AFTER_HEADER]: String(budget.retryAfterSeconds) },
      }),
    };
  }
  if (withPhoto) {
    const photoLimit = await checkRateLimit(rateLimiters.coachPhoto, athleteId, {
      failClosed: true,
    });
    if (!photoLimit.ok) {
      const limited = rateLimitJsonResponse(photoLimit, COACH_PHOTO_CAP_COPY);
      return { blocked: NextResponse.json(limited.body, { status: limited.status }) };
    }
  }
  return { budgetWarning: budget.warning };
}

type CoachReplyInput = {
  athleteId: string;
  system: string;
  messages: UIMessage[];
  practicedSports: Awaited<ReturnType<typeof buildCoachContext>>['practicedSports'];
  /** Nutrition hidden in Pages et widgets: the coach cannot write to the food log. */
  nutritionIsOn: boolean;
  budgetWarning: BudgetWarning;
  timing: CoachChatTiming;
  scope: CoachRequestScope;
  /** Set when the server owns the thread: the answer is saved to it when it ends. */
  conversationId: string | null;
  /** The meal read from the question's photo: its card opens the answer (ADR-219). */
  meal?: DescribedMeal | null;
  /** The data card the question called for, chosen by rules and read before the model (ADR-220). */
  card?: CoachDataCardPart | null;
};

/** One model call of a coach turn: the first, or the retry of an answer that came back empty. */
type CoachAttempt = {
  name: 'first' | 'empty-answer-retry';
  model: string;
  reasoning: CoachRequestScope['reasoning'] | 'none';
};

type CoachAttemptEnd = { outcome: CoachChatOutcome; finishReason: FinishReason };

/**
 * A reasoning model can spend its whole turn thinking and write nothing: measured in production,
 * 13 s for 1 024 reasoning tokens and no text. The athlete then faced an empty bubble. The retry
 * asks another model, without reasoning, once; its facts are all in the prompt.
 */
const EMPTY_ANSWER_RETRY: CoachAttempt = {
  name: 'empty-answer-retry',
  model: COACH_EMPTY_ANSWER_RETRY_MODEL,
  reasoning: 'none',
};

/**
 * How the turn ends (ADR-156). In a stored conversation, with Redis to say a stop through, the
 * answer outlives its connection: it ends on the athlete's Stop or when it is written, and the
 * function is kept alive until it is saved. Otherwise it ends with the request, as before.
 */
export async function turnLifetime(conversationId: string | null, requestSignal: AbortSignal) {
  if (!conversationId || !canOutliveTheRequest()) {
    return { signal: requestSignal, ended: async (_saved: Promise<void>) => {} };
  }
  await markTurnRunning(conversationId);
  const stop = turnStopSignal(conversationId);
  let finish: () => void = () => {};
  const done = new Promise<void>((resolve) => {
    finish = resolve;
  });
  after(() => done);
  return {
    signal: stop.signal,
    // « Running » is cleared once the answer is saved: a client that lost the stream reads the
    // conversation then and finds the whole answer.
    ended: async (saved: Promise<void>) => {
      stop.dispose();
      await saved.catch(() => undefined);
      await markTurnEnded(conversationId).catch(() => undefined);
      finish();
    },
  };
}

async function streamCoachReply(
  input: CoachReplyInput,
  requestSignal: AbortSignal,
): Promise<Response> {
  const lifetime = await turnLifetime(input.conversationId, requestSignal);
  const generate = await coachGenerator(input, lifetime.signal);
  const save = saveWhenTheAnswerEnds(input);
  const recordTrace = coachTurnRecorder(input);
  let lastEnd: CoachAttemptEnd | undefined;
  const stream = createUIMessageStream({
    originalMessages: input.messages,
    onError: () => COACH_STREAM_ERROR_COPY,
    onEnd: ({ messages, isAborted }) => {
      // Save what landed: the full answer, or the user turn + any partial if the athlete stopped.
      void lifetime.ended(save(messages));
      recordTrace({ isAborted, end: lastEnd, messages });
      if (isAborted) {
        console.info('[coach-chat] aborted', { conversationId: input.conversationId });
      }
    },
    execute: async ({ writer }) => {
      const first = generate({
        name: 'first',
        model: COACH_MODEL,
        reasoning: input.scope.reasoning,
      });
      // The card comes first, before the model's first token: it is what was asked for.
      const opensOnACard = Boolean(input.meal || input.card);
      if (opensOnACard) {
        writer.write({ type: 'start' });
      }
      if (input.meal) {
        writer.write({ type: COACH_MEAL_PART, id: 'meal', data: input.meal });
      } else if (input.card) {
        writer.write({ type: COACH_DATA_CARD_PART, id: 'card', data: input.card });
      }
      // One card per answer: a card tool the model calls anyway draws nothing over the laid one.
      const laidOut = input.card ? COACH_CARD_TOOLS : [];
      await pipeAttempt(writer, first.stream, {
        ...(opensOnACard ? { sendStart: false } : {}),
        sendFinish: false,
        activeTools: input.scope.tools,
        laidOut,
      });
      const end = first.end();
      lastEnd = end;
      if (end?.outcome.emptyAnswer) {
        const retry = generate(EMPTY_ANSWER_RETRY);
        await pipeAttempt(writer, retry.stream, {
          sendStart: false,
          activeTools: input.scope.tools,
          laidOut,
        });
        lastEnd = retry.end();
        return;
      }
      writer.write({ type: 'finish', finishReason: end?.finishReason });
    },
  });
  return createUIMessageStreamResponse({
    stream,
    headers: withAiBudgetWarningHeader({}, input.budgetWarning),
    // Consume so `onEnd` still runs once the client is gone. A Stop ends the turn through
    // `turnLifetime`'s signal, never the connection (ADR-156).
    consumeSseStream: consumeStream,
  });
}

/** A coach answer written by the server, not a model: no tokens, saved like any other. */
function fixedCoachReply(
  input: Pick<CoachReplyInput, 'athleteId' | 'messages' | 'conversationId'>,
  text: string,
): Response {
  const save = saveWhenTheAnswerEnds(input);
  const stream = createUIMessageStream({
    originalMessages: input.messages,
    onEnd: ({ messages }) => save(messages),
    execute: ({ writer }) => {
      writer.write({ type: 'start' });
      writer.write({ type: 'text-start', id: 'fixed' });
      writer.write({
        type: 'text-delta',
        id: 'fixed',
        delta: currentLocale() === 'en' ? englishCopy(text) : text,
      });
      writer.write({ type: 'text-end', id: 'fixed' });
      writer.write({ type: 'finish', finishReason: 'stop' });
    },
  });
  return createUIMessageStreamResponse({ stream, consumeSseStream: consumeStream });
}

/**
 * Writes the turn's trace when it ends, kept alive past the response like the save. The model's
 * own numbers come from the attempt that ran last, the retry when there was one.
 */
function coachTurnRecorder(
  input: CoachReplyInput,
): (ended: {
  isAborted: boolean;
  end: CoachAttemptEnd | undefined;
  messages: UIMessage[];
}) => void {
  let pending: Promise<void> | undefined;
  after(() => pending);
  return ({ isAborted, end, messages }) => {
    const outcome: CoachTurnOutcome = coachTurnOutcome({
      isAborted,
      finishedWithoutAnswer: end ? end.outcome.emptyAnswer : null,
    });
    pending = saveCoachTurnTrace(
      coachTurnTraceRecord({
        athleteId: input.athleteId,
        conversationId: input.conversationId,
        intent: input.scope.intent,
        systemPrompt: input.system,
        turn: coachTurnFromMessages(messages),
        outcome,
        model: end?.outcome.servedModel ?? null,
        finishReason: end?.outcome.finishReason ?? null,
        measures: input.timing.summary(),
      }),
    );
  };
}

/**
 * The save `onEnd` starts, kept alive past the response: Vercel freezes the function once the
 * stream closes, and a save left floating there was lost — the next question then reached the
 * model without the answer before it (2026-10-25). `after` must be registered while the request
 * runs, so it is set up here and waits for whatever `onEnd` started.
 */
function saveWhenTheAnswerEnds(
  input: Pick<CoachReplyInput, 'athleteId' | 'conversationId'>,
): (messages: UIMessage[]) => Promise<void> {
  let pending: Promise<void> | undefined;
  if (input.conversationId) {
    after(() => pending);
  }
  return (messages) => {
    pending = saveServerHistory(input, messages);
    return pending;
  };
}

async function saveServerHistory(
  input: Pick<CoachReplyInput, 'athleteId' | 'conversationId'>,
  messages: UIMessage[],
): Promise<void> {
  if (!input.conversationId) {
    return;
  }
  try {
    await saveConversationMessages(input.athleteId, input.conversationId, messages);
  } catch (error) {
    console.error('[coach-chat] save', describeCoachChatError(error));
  }
}

async function loadStoredMessages(athleteId: string, conversationId: string) {
  const conversation = await getConversation(athleteId, conversationId);
  return conversation && Array.isArray(conversation.messages)
    ? (conversation.messages as unknown[])
    : null;
}

/**
 * Chunk by chunk rather than `writer.merge`: merged streams are piped concurrently, and the
 * turn's finish must not overtake the first attempt's last words.
 */
async function pipeAttempt(
  writer: UIMessageStreamWriter,
  stream: ReadableStream<TextStreamPart<ToolSet>>,
  options: {
    sendStart?: boolean;
    sendFinish?: boolean;
    activeTools?: readonly string[] | null;
    laidOut?: readonly string[];
  },
): Promise<void> {
  const { activeTools, laidOut, ...streamOptions } = options;
  // The SDK default is an English « An error occurred. »; the cause is in the logs.
  const chunks = toUIMessageStream({ stream, onError: coachStreamErrorCopy, ...streamOptions });
  const reader = chunks.getReader();
  // One filter per text part: what reaches the app is also what is saved and traced.
  const filters = new Map<string, ReturnType<typeof createCodeBlockFilter>>();
  const hidden = new Set<string>();
  for (let next = await reader.read(); !next.done; next = await reader.read()) {
    const chunk = next.value;
    if (isInactiveToolChunk(chunk, activeTools ?? null, hidden, laidOut)) {
      continue;
    }
    if (chunk.type === 'text-start') {
      filters.set(chunk.id, createCodeBlockFilter());
    }
    if (chunk.type !== 'text-delta' && chunk.type !== 'text-end') {
      writer.write(chunk);
      continue;
    }
    const filter = filters.get(chunk.id);
    const shown =
      chunk.type === 'text-delta' ? (filter?.push(chunk.delta) ?? chunk.delta) : filter?.end();
    if (shown) {
      writer.write({ type: 'text-delta', id: chunk.id, delta: shown });
    }
    if (chunk.type === 'text-end') {
      writer.write(chunk);
    }
  }
}

/**
 * A call to a tool this turn did not offer (ADR-219): the model named one from memory, the SDK
 * answered « no such tool », and the app drew a failed card for an action nobody asked — a
 * meal photo once ended on « Modifier une séance · Échec ». Hidden from the stream, the save and
 * the trace; the model still reads the refusal and goes on. `hidden` collects the call ids.
 *
 * `laidOut` names the card tools of a turn whose card the server already laid (ADR-220): offered
 * still, so the prompt's cached prefix does not change, but their card is not drawn twice.
 */
export function isInactiveToolChunk(
  chunk: { type: string; toolCallId?: string; toolName?: string },
  activeTools: readonly string[] | null,
  hidden: Set<string>,
  laidOut: readonly string[] = [],
): boolean {
  if (!chunk.type.startsWith('tool-') || !chunk.toolCallId) {
    return false;
  }
  const { toolName } = chunk;
  const notOffered =
    activeTools !== null && toolName !== undefined && !activeTools.includes(toolName);
  if (notOffered || (toolName !== undefined && laidOut.includes(toolName))) {
    hidden.add(chunk.toolCallId);
  }
  return hidden.has(chunk.toolCallId);
}

function cardPartAsText(part: { type: string; data: unknown }): string | undefined {
  if (part.type === COACH_MEAL_PART) {
    return mealPartAsText(part.data);
  }
  return part.type === COACH_DATA_CARD_PART ? laidCardAsText(part.data) : undefined;
}

/** The shared parts of every attempt of this turn, built once: history, tools, logging. */
async function coachGenerator(input: CoachReplyInput, abortSignal: AbortSignal) {
  const { athleteId, timing } = input;
  // A tool call a stream left without result (a cut connection) is dropped rather than sent:
  // the provider would reject the whole request.
  // An inbox thread opens on the coach's own messages (ADR-155).
  const history = inboxSafeHistory(
    await convertToModelMessages(input.messages, {
      ignoreIncompleteToolCalls: true,
      // A card of an earlier turn is what the coach knows of what the athlete was shown.
      convertDataPart: (part) => {
        const text = cardPartAsText(part);
        return text ? { type: 'text', text } : undefined;
      },
    }),
  );
  const messages = input.card ? withLaidCardNote(history, laidCardNote(input.card)) : history;
  const tools = createCoachTools(athleteId, {
    practicedSports: input.practicedSports,
    setsMorningLength: lastCoachDiscussMetadata(input.messages)?.discussKind === 'morning-brief',
  });
  // Nutrition hidden: the coach cannot write to the food log.
  const scope = input.nutritionIsOn
    ? input.scope
    : withoutTool(input.scope, 'logFoods', Object.keys(tools) as CoachToolName[]);
  return (attempt: CoachAttempt) => {
    let end: CoachAttemptEnd | undefined;
    const result = streamText({
      model: attempt.model,
      system: input.system,
      messages,
      tools,
      abortSignal,
      ...coachChatGenerationSettings(scope, {
        athleteId,
        isAtGym: saysGym(input.messages),
      }),
      reasoning: attempt.reasoning,
      // Spans keep tokens, latency and outcome; the prompt and the answer, which carry the athlete's
      // health context, stay in our database and are not sent to Langfuse (ADR-117).
      telemetry: { functionId: 'coach-chat', recordInputs: false, recordOutputs: false },
      onChunk: ({ chunk }) => {
        if (chunk.type === 'text-delta') {
          timing.firstText();
        }
      },
      onError: ({ error }) => {
        console.error('[coach-chat] stream error', {
          attempt: attempt.name,
          ...describeCoachChatError(error),
          ...timing.summary(),
        });
      },
      onAbort: () => {
        console.info('[coach-chat] aborted', { attempt: attempt.name, ...timing.summary() });
      },
      onEnd: (event) => {
        const { usage, steps } = event;
        void recordAiUsage(athleteId, 'coach', { ...usage, model: attempt.model });
        timing.note('steps', steps.length);
        timing.note('inputTokens', usage.inputTokens ?? 0);
        // Read from the provider's prompt cache: whether consecutive turns reuse their prefix.
        timing.note('cachedInputTokens', usage.inputTokenDetails?.cacheReadTokens ?? 0);
        timing.note('outputTokens', usage.outputTokens ?? 0);
        timing.note('reasoningTokens', usage.outputTokenDetails?.reasoningTokens ?? 0);
        end = { outcome: describeCoachChatOutcome(event), finishReason: event.finishReason };
        logCoachChatEnd(end.outcome, timing, attempt.name);
      },
    });
    return { stream: result.stream, end: () => end };
  };
}

/** An empty answer is logged as a warning so the log level alone finds it. */
function logCoachChatEnd(
  outcome: CoachChatOutcome,
  timing: CoachChatTiming,
  attempt: CoachAttempt['name'],
): void {
  const line = { attempt, ...timing.summary(), ...outcome };
  if (outcome.emptyAnswer) {
    console.warn('[coach-chat] empty answer', line);
    return;
  }
  console.info('[coach-chat] timing', line);
}

/**
 * A meal photo turn once the guard has passed (ADR-219): the meal read, and the prompt told of
 * it. A photo with no meal on it goes back to the turn it would have been, prompt rebuilt.
 */
async function settleMealTurn(input: {
  athleteId: string;
  /** The question's words speak of food: a photo with no meal on it gets one sentence, no model. */
  asksAboutFood: boolean;
  noMealReply: () => Response;
  mealQuestion: { photo: string; words: string } | null;
  askedScope: CoachRequestScope;
  mealScope: CoachRequestScope;
  prompt: ReturnType<typeof buildCoachSystemPrompt>;
  buildPrompt: (scope: CoachRequestScope) => ReturnType<typeof buildCoachSystemPrompt>;
  timing: CoachChatTiming;
  abortSignal: AbortSignal;
}) {
  const { mealQuestion } = input;
  const meal = mealQuestion
    ? await readMealPhoto({
        athleteId: input.athleteId,
        ...mealQuestion,
        abortSignal: input.abortSignal,
      })
    : null;
  if (mealQuestion) {
    input.timing.mark('meal');
  }
  // Food asked about, no meal seen: the general coach once read the day's scores and the athlete's
  // fatigue into a cartoon (prod, 2026-12-20). One sentence that says how to retake it.
  if (meal === 'no-meal' && input.asksAboutFood) {
    return { reply: input.noMealReply() };
  }
  const read = meal === 'no-meal' ? null : meal;
  // No meal read: the general coach answers the photo, with the context it would have had.
  const scope = mealQuestion && !read ? input.askedScope : input.mealScope;
  const built = await (mealQuestion && !read ? input.buildPrompt(scope) : input.prompt);
  return {
    ...built,
    meal: read,
    scope,
    system: read ? built.system + mealPhotoInstructions(read) : built.system,
  };
}

/** A client that draws `data-card` parts says so; another keeps the cards the model calls for. */
function drawsLaidCards(body: unknown): boolean {
  return (body as { widgets?: unknown } | null)?.widgets === 1;
}

/**
 * The data card a question calls for, chosen by rules (ADR-220), its read started beside the
 * guard and the prompt. A question that calls for none costs nothing.
 */
function startLaidCard(turn: {
  athleteId: string;
  body: unknown;
  question: string;
  hasPhoto: boolean;
}) {
  const kind = planCoachWidget({ ...turn, drawsLaidCards: drawsLaidCards(turn.body) });
  const read = kind ? layCoachCard(kind, turn.athleteId) : null;
  return {
    /** The food log hidden by the athlete hides its card too. */
    settle: async (nutritionIsOn: boolean) =>
      kind === 'nutritionDay' && !nutritionIsOn ? null : await read,
    /** For the log: the card laid, the one that had nothing to show, or none. */
    label: (card: CoachDataCardPart | null) => card?.card.kind ?? (kind ? `${kind}:empty` : 'none'),
  };
}

export async function POST(req: Request) {
  if (!isCoachConfigured()) {
    return NextResponse.json(
      {
        error: 'Coach IA non configuré. Ajoute une clé AI_GATEWAY_API_KEY dans .env.',
      },
      { status: 503 },
    );
  }

  const timing = startCoachChatTiming();
  const athleteId = await getCurrentAthleteId();
  const body: unknown = await req.json().catch(() => null);
  const history = await readCoachChatHistory(body, (id) => loadStoredMessages(athleteId, id));
  if (!history.ok) {
    return historyErrorResponse(history.reason);
  }
  const { messages, conversationId } = history;

  // Discuss metadata is client-supplied: entitlements are settled here, before
  // any kind-specific data is read or any model call is made.
  const discuss = await resolveCoachDiscussServerContext(athleteId, messages);
  if (discuss.status === 'forbidden') {
    return NextResponse.json({ error: discuss.error }, { status: 403 });
  }

  const question = lastUserText(messages);
  const withPhoto = hasPhoto(messages);
  if (isPromptOverride(question)) {
    const guard = await guardCoachChat(athleteId, withPhoto);
    if ('blocked' in guard) {
      return guard.blocked;
    }
    console.info('[coach-chat] off-scope', { conversationId });
    return fixedCoachReply({ athleteId, messages, conversationId }, COACH_OFF_SCOPE_REPLY);
  }

  const askedScope = coachRequestScope(
    classifyCoachIntent({
      lastUserText: question,
      discussKind: lastCoachDiscussMetadata(messages)?.discussKind ?? null,
      isPlanningThread: isPlanningThread(messages),
      isMealThread: isMealThread(messages),
      hasPhoto: withPhoto,
    }),
  );
  // A photo that may be a meal is read as one first (ADR-219); the prompt is built for that turn.
  const mealQuestion = withPhoto ? mealPhotoQuestion(messages, askedScope.intent) : null;
  const buildPrompt = (scope: CoachRequestScope) =>
    buildCoachSystemPrompt(athleteId, discuss.loadBlock, scope, timing);

  // The guard (consent, rate limit, budget) and the prompt's reads run together: nothing
  // reaches the model before the guard has passed, but neither waits on the other.
  const mealPrompt = mealQuestion ? mealPhotoScope(askedScope) : askedScope;
  const prompt = buildPrompt(mealPrompt);
  prompt.catch(() => undefined);
  // The card the question calls for is read beside them; nothing of it is sent before the guard.
  const laidCard = startLaidCard({ athleteId, body, question, hasPhoto: withPhoto });
  const guard = await guardCoachChat(athleteId, withPhoto);
  timing.mark('guard');
  if ('blocked' in guard) {
    return guard.blocked;
  }
  const settled = await settleMealTurn({
    athleteId,
    asksAboutFood: askedScope.intent === 'nutrition',
    noMealReply: () =>
      fixedCoachReply({ athleteId, messages, conversationId }, COACH_NO_MEAL_ON_PHOTO_REPLY),
    mealQuestion,
    askedScope,
    mealScope: mealPrompt,
    prompt,
    buildPrompt,
    timing,
    abortSignal: req.signal,
  });
  if (settled.reply) {
    return settled.reply;
  }
  const { meal, scope, system, practicedSports, nutritionIsOn } = settled;
  const card = await laidCard.settle(nutritionIsOn);
  timing.mark('prompt');
  timing.note('promptChars', system.length);
  timing.note('messages', messages.length);
  // 1 on a photo turn: filters the logs for their latency and empty-answer rate.
  timing.note('photo', withPhoto ? 1 : 0);
  console.info('[coach-chat] scope', {
    intent: scope.intent,
    tools: scope.tools?.length ?? 'all',
    card: laidCard.label(card),
  });
  return withCoachTrace({ traceName: 'coach-chat', athleteId, tags: ['chat', scope.intent] }, () =>
    streamCoachReply(
      {
        athleteId,
        system,
        messages,
        practicedSports,
        nutritionIsOn,
        budgetWarning: guard.budgetWarning,
        timing,
        scope,
        conversationId,
        meal,
        card,
      },
      req.signal,
    ),
  );
}
