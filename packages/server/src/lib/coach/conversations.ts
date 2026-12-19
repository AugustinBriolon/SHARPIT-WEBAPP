import type { Prisma } from '@prisma/client';
import { withoutPhotoBytes } from '@sharpit/server/lib/coach/chat/coach-chat-photos';
import { isSet } from '@sharpit/shared/value';
import { sanitizeCoachCopy } from '@sharpit/app/lib/coach/sanitize-coach-copy';
import { prisma } from '@sharpit/db/client';
import { keepInboxMessages } from '@sharpit/server/lib/coach/coach-inbox';

const DEFAULT_TITLE = 'Nouvelle conversation';
const TITLE_MAX = 60;

function sanitizeAssistantMessageParts(parts: unknown): unknown {
  if (!Array.isArray(parts)) {
    return parts;
  }
  return parts.map((part) => {
    if (
      typeof part === 'object' &&
      part !== null &&
      (part as { type?: string }).type === 'text' &&
      typeof (part as { text?: unknown }).text === 'string'
    ) {
      return { ...part, text: sanitizeCoachCopy((part as { text: string }).text) };
    }
    return part;
  });
}

/** Strip AI-slop dashes from assistant text parts before persist / after load. */
export function sanitizeConversationMessages(input: unknown): unknown {
  // A photo is read for its turn and never stored (coach-chat-photos).
  const messages = withoutPhotoBytes(input);
  if (!Array.isArray(messages)) {
    return messages;
  }
  return messages.map((message) => {
    if (
      typeof message !== 'object' ||
      message === null ||
      (message as { role?: string }).role !== 'assistant'
    ) {
      return message;
    }
    return {
      ...message,
      parts: sanitizeAssistantMessageParts((message as { parts?: unknown }).parts),
    };
  });
}

function extractTextFromUserMessage(message: unknown): string | null {
  if (
    typeof message !== 'object' ||
    message === undefined ||
    message === null ||
    (message as { role?: string }).role !== 'user'
  ) {
    return null;
  }
  const { parts } = message as { parts?: unknown };
  if (!Array.isArray(parts)) {
    return null;
  }
  const text = parts
    .filter(
      (p): p is { type: 'text'; text: string } =>
        typeof p === 'object' &&
        isSet(p) &&
        (p as { type?: string }).type === 'text' &&
        typeof (p as { text?: unknown }).text === 'string',
    )
    .map((p) => p.text)
    .join(' ')
    .trim();
  return text || null;
}

/** Dérive un titre lisible à partir du premier message utilisateur. */
function deriveTitle(messages: unknown): string {
  if (!Array.isArray(messages)) {
    return DEFAULT_TITLE;
  }
  for (const message of messages) {
    const text = extractTextFromUserMessage(message);
    if (text) {
      return text.length > TITLE_MAX ? `${text.slice(0, TITLE_MAX)}…` : text;
    }
  }
  return DEFAULT_TITLE;
}

/** Liste des conversations (sans les messages, pour la sidebar). */
export async function listConversations(athleteId: string) {
  const rows = await prisma.conversation.findMany({
    where: { athleteId },
    orderBy: { updatedAt: 'desc' },
    select: { id: true, title: true, createdAt: true, updatedAt: true, messages: true },
  });

  return rows
    .filter((row) => Array.isArray(row.messages) && row.messages.length > 0)
    .map(({ messages: _messages, ...summary }) => summary);
}

export async function getConversation(athleteId: string, id: string) {
  const conversation = await prisma.conversation.findFirst({ where: { id, athleteId } });
  if (!conversation) {
    return null;
  }
  return {
    ...conversation,
    messages: sanitizeConversationMessages(conversation.messages) as Prisma.JsonValue,
  };
}

/** Crée une conversation à partir de ses premiers messages (titre auto). */
export async function createConversation(athleteId: string, messages: unknown) {
  if (!Array.isArray(messages) || messages.length === 0) {
    throw new Error('Une conversation doit contenir au moins un message.');
  }
  const cleanedMessages = sanitizeConversationMessages(messages);
  return prisma.conversation.create({
    data: {
      athleteId,
      title: deriveTitle(cleanedMessages),
      messages: cleanedMessages as Prisma.InputJsonValue,
    },
  });
}

/** Enregistre l'historique complet ; régénère le titre s'il est encore par défaut. */
export async function saveConversationMessages(athleteId: string, id: string, messages: unknown) {
  const existing = await prisma.conversation.findFirst({
    where: { id, athleteId },
    select: { title: true, messages: true },
  });
  if (!existing) {
    return null;
  }

  // A coach message the inbox wrote while this copy was open stays (ADR-155).
  const cleanedMessages = sanitizeConversationMessages(
    keepInboxMessages(existing.messages, messages ?? []),
  );
  const shouldRetitle = existing.title === DEFAULT_TITLE;
  const { count } = await prisma.conversation.updateMany({
    where: { id, athleteId },
    data: {
      messages: cleanedMessages as Prisma.InputJsonValue,
      ...(shouldRetitle ? { title: deriveTitle(cleanedMessages) } : {}),
    },
  });
  if (count === 0) {
    return null;
  }
  return prisma.conversation.findUnique({ where: { id } });
}

export async function renameConversation(athleteId: string, id: string, title: string) {
  const clean = title.trim().slice(0, TITLE_MAX) || DEFAULT_TITLE;
  const { count } = await prisma.conversation.updateMany({
    where: { id, athleteId },
    data: { title: clean },
  });
  if (count === 0) {
    return null;
  }
  return prisma.conversation.findUnique({ where: { id } });
}

export async function deleteConversation(athleteId: string, id: string) {
  const owned = await prisma.conversation.findFirst({
    where: { id, athleteId },
    select: { id: true },
  });
  if (!owned) {
    return null;
  }
  // The « Pas utile » kept on its answers hold their text: they go with the conversation.
  const [, deleted] = await prisma.$transaction([
    prisma.coachAnswerFeedback.deleteMany({ where: { athleteId, conversationId: id } }),
    prisma.conversation.delete({ where: { id } }),
  ]);
  return deleted;
}
