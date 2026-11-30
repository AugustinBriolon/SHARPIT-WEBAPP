import { z } from 'zod';
import { prisma } from '@sharpit/db/client';

/** Why an answer did not help, as the athlete picks it on the phone. */
export const COACH_ANSWER_FEEDBACK_REASONS = [
  'INACCURATE',
  'STALE_DATA',
  'UNSAFE',
  'OFF_TOPIC',
  'TONE',
  'OTHER',
] as const;

export const coachAnswerFeedbackSchema = z.object({
  conversationId: z.string().trim().min(1).max(64),
  messageId: z.string().trim().min(1).max(128),
  reason: z.enum(COACH_ANSWER_FEEDBACK_REASONS),
  note: z.string().trim().max(500).optional(),
});

export type CoachAnswerFeedbackInput = z.infer<typeof coachAnswerFeedbackSchema>;

const ANSWER_TEXT_MAX = 8000;

/** The text of one assistant message of a stored conversation, or null when it is not there. */
export function assistantAnswerText(messages: unknown, messageId: string): string | null {
  if (!Array.isArray(messages)) {
    return null;
  }
  const message = messages.find(
    (entry): entry is { id: string; role: string; parts?: unknown } =>
      typeof entry === 'object' && entry !== null && (entry as { id?: unknown }).id === messageId,
  );
  if (!message || message.role !== 'assistant') {
    return null;
  }
  const parts = Array.isArray(message.parts) ? message.parts : [];
  const text = parts
    .flatMap((part) =>
      typeof part === 'object' &&
      part !== null &&
      (part as { type?: unknown }).type === 'text' &&
      typeof (part as { text?: unknown }).text === 'string'
        ? [(part as { text: string }).text]
        : [],
    )
    .join('\n')
    .trim();
  return text.slice(0, ANSWER_TEXT_MAX);
}

/**
 * Records « Pas utile » on one answer of the athlete's own conversation, keeping the text read.
 * A second tap on the same answer replaces the reason. Null when the answer is not theirs.
 */
export async function recordCoachAnswerFeedback(
  athleteId: string,
  input: CoachAnswerFeedbackInput,
): Promise<{ id: string } | null> {
  const conversation = await prisma.conversation.findFirst({
    where: { id: input.conversationId, athleteId },
    select: { messages: true },
  });
  const answerText = conversation
    ? assistantAnswerText(conversation.messages, input.messageId)
    : null;
  if (answerText === null) {
    return null;
  }
  const fields = {
    conversationId: input.conversationId,
    reason: input.reason,
    note: input.note || null,
    answerText,
  };
  return prisma.coachAnswerFeedback.upsert({
    where: { athleteId_messageId: { athleteId, messageId: input.messageId } },
    create: { athleteId, messageId: input.messageId, ...fields },
    update: fields,
    select: { id: true },
  });
}
