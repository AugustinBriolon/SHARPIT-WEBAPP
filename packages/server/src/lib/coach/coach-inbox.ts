import type { Prisma } from '@prisma/client';
import { randomUUID } from 'node:crypto';
import { prisma } from '@sharpit/db/client';

/**
 * The coach's inbox (ADR-155): the moments SharpIt reaches out on its own — the morning
 * proposal, a missed key session, the week in review — kept as coach messages in one
 * conversation the athlete can answer, instead of a push that ends at the lock screen.
 *
 * The inbox is an ordinary `Conversation`: its first message carries `metadata.inbox`, which
 * finds it again (renaming it changes nothing) and needs no migration. Each message is written
 * from figures already computed — never a model call — and keyed so a retry never doubles it.
 */

export const COACH_INBOX_TITLE = 'Ton coach';

export type CoachInboxKind = 'morning' | 'missed' | 'weekly' | 'checkin' | 'goal';

/** What a tap on the message opens, in the push payload's own shape. */
export type CoachInboxAction = {
  label: string;
  url: string;
  catchUp?: { label: string; day: string };
};

export type CoachInboxEntry = {
  kind: CoachInboxKind;
  /** Unique per moment (« missed:2026-11-29 »): the same moment is written once. */
  key: string;
  text: string;
  action: CoachInboxAction | null;
};

type InboxMetadata = {
  kind: CoachInboxKind;
  key: string;
  at: string;
  action: CoachInboxAction | null;
};

type InboxMessage = {
  id: string;
  role: 'assistant';
  parts: { type: 'text'; text: string }[];
  metadata: { inbox: InboxMetadata };
};

/** The inbox metadata of a stored UI message, or null for any other message. */
export function inboxMetadataOf(message: unknown): InboxMetadata | null {
  const inbox = (message as { metadata?: { inbox?: unknown } } | null)?.metadata?.inbox;
  if (!inbox || typeof inbox !== 'object') {
    return null;
  }
  const { key, at } = inbox as Partial<InboxMetadata>;
  return typeof key === 'string' && typeof at === 'string' ? (inbox as InboxMetadata) : null;
}

export function buildInboxMessage(entry: CoachInboxEntry, now: Date): InboxMessage {
  return {
    id: `inbox-${randomUUID()}`,
    role: 'assistant',
    parts: [{ type: 'text', text: entry.text }],
    metadata: {
      inbox: { kind: entry.kind, key: entry.key, at: now.toISOString(), action: entry.action },
    },
  };
}

/** The athlete's inbox: the oldest conversation whose first message is an inbox message. */
async function findInbox(athleteId: string) {
  const [row] = await prisma.$queryRaw<{ id: string }[]>`
    SELECT "id" FROM "Conversation"
    WHERE "athleteId" = ${athleteId}
      AND jsonb_typeof("messages") = 'array'
      AND ("messages" -> 0 -> 'metadata' -> 'inbox') IS NOT NULL
    ORDER BY "createdAt" ASC
    LIMIT 1`;
  if (!row) {
    return null;
  }
  return prisma.conversation.findUnique({
    where: { id: row.id },
    select: { id: true, messages: true },
  });
}

/**
 * Adds a coach message to the inbox, creating the inbox with it if there is none. Nothing is
 * written when a message with the same key is already there. Never throws: a push must not
 * fail because its message could not be kept.
 */
export async function postToCoachInbox(
  athleteId: string,
  entry: CoachInboxEntry,
  now: Date = new Date(),
): Promise<'posted' | 'duplicate' | 'failed'> {
  try {
    const message = buildInboxMessage(entry, now);
    const inbox = await findInbox(athleteId);
    if (!inbox) {
      await prisma.conversation.create({
        data: {
          athleteId,
          title: COACH_INBOX_TITLE,
          messages: [message] as unknown as Prisma.InputJsonValue,
        },
      });
      return 'posted';
    }
    const messages = Array.isArray(inbox.messages) ? inbox.messages : [];
    if (messages.some((stored) => inboxMetadataOf(stored)?.key === entry.key)) {
      return 'duplicate';
    }
    await prisma.conversation.update({
      where: { id: inbox.id },
      data: { messages: [...messages, message] as unknown as Prisma.InputJsonValue },
    });
    return 'posted';
  } catch (error) {
    console.error('[coach-inbox] post', { kind: entry.kind, hasError: Boolean(error) });
    return 'failed';
  }
}

export type CoachInboxStatus = {
  conversationId: string | null;
  /** When each inbox message arrived, newest first (at most 20): the app counts what is new. */
  recent: string[];
  /** What each is about, in the same order: the app shows the morning's proposal live (ADR-248). */
  kinds: CoachInboxKind[];
};

/**
 * A morning proposal is about its own day: past it, « Voir la proposition » opens nothing, so it
 * stays in the thread but is no longer counted as news (the athlete's call, 2026-12-03).
 */
export function isExpiredInboxMessage(inbox: InboxMetadata, todayDayId: string): boolean {
  return inbox.kind === 'morning' && inbox.key !== `morning:${todayDayId}`;
}

export async function coachInboxStatus(
  athleteId: string,
  todayDayId: string,
): Promise<CoachInboxStatus> {
  const inbox = await findInbox(athleteId);
  if (!inbox) {
    return { conversationId: null, recent: [], kinds: [] };
  }
  const messages = Array.isArray(inbox.messages) ? inbox.messages : [];
  const recent = messages
    .map((message) => inboxMetadataOf(message))
    .filter((inbox): inbox is InboxMetadata => inbox !== null)
    .filter((inbox) => !isExpiredInboxMessage(inbox, todayDayId))
    .sort((a, b) => b.at.localeCompare(a.at))
    .slice(0, 20);
  return {
    conversationId: inbox.id,
    recent: recent.map((message) => message.at),
    kinds: recent.map((message) => message.kind),
  };
}

/**
 * A client saving its copy of the thread must not erase a coach message written meanwhile:
 * the stored inbox messages its copy lacks are kept, after its own.
 */
export function keepInboxMessages(stored: unknown, incoming: unknown): unknown {
  if (!Array.isArray(stored) || !Array.isArray(incoming)) {
    return incoming;
  }
  const incomingIds = new Set(
    incoming.map((message) => (message as { id?: unknown } | null)?.id).filter(Boolean),
  );
  const missing = stored.filter(
    (message) =>
      inboxMetadataOf(message) !== null &&
      !incomingIds.has((message as { id?: unknown } | null)?.id),
  );
  return missing.length === 0 ? incoming : [...incoming, ...missing];
}
