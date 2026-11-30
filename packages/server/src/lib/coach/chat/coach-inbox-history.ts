import type { ModelMessage } from 'ai';

/**
 * Said in the athlete's place ahead of an inbox thread (ADR-155): the coach wrote first, and the
 * providers (Gemini, Claude) refuse a conversation that opens on the assistant.
 */
export const INBOX_OPENING_TURN =
  '(Messages que tu m’as envoyés de toi-même : proposition du matin, séance manquée, bilan de la semaine.)';

/**
 * A history the providers accept: a user turn first, and the coach's consecutive messages in one
 * turn — the inbox can hold several before the athlete answers.
 */
export function inboxSafeHistory(messages: ModelMessage[]): ModelMessage[] {
  const merged: ModelMessage[] = [];
  for (const message of messages) {
    const previous = merged.at(-1);
    if (previous?.role === 'assistant' && message.role === 'assistant') {
      merged[merged.length - 1] = {
        ...previous,
        content: [...asParts(previous.content), ...asParts(message.content)],
      } as ModelMessage;
    } else {
      merged.push(message);
    }
  }
  const first = merged.find((message) => message.role !== 'system');
  if (first?.role === 'assistant') {
    merged.splice(merged.indexOf(first), 0, { role: 'user', content: INBOX_OPENING_TURN });
  }
  return merged;
}

function asParts(content: ModelMessage['content']) {
  return typeof content === 'string' ? [{ type: 'text' as const, text: content }] : content;
}
