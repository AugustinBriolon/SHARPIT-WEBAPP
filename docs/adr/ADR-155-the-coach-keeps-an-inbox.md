# ADR-155: The coach keeps an inbox

**Status:** Accepted
**Date:** 2026-11-30
**Author:** Augustin Briolon (with Claude Code)
**Related:** ADR-057 (server-owned conversations), ADR-153 (post-session question), ADR-154
(tappable answers), positioning 2026-10-02 (C1 morning proposal, F1 missed session, weekly review),
`research/competitive-gap-roadmap.md` item 3

---

## Context

SharpIt already reaches out on its own:

- C1: the morning proposal for a lighter session;
- F1: « Dommage pour hier » after a missed key session;
- the weekly review being ready.

Each of these is a push and nothing else. Once the notification is dismissed, the moment is gone:
the athlete cannot answer it, and the coach cannot see that it said it. RestOrTrain keeps such
messages as coach items opened in the chat, and Zing keeps proactive messages with an unread count.

---

## Decision

The three moments are also written as coach messages in one conversation, the **inbox**.

- **Storage, no migration.** The inbox is an ordinary `Conversation` titled « Ton coach ». It is
  found again by its first message's `metadata.inbox` (raw SQL on `messages -> 0`), so renaming it
  changes nothing. A message is a UI message with
  `metadata.inbox = { kind, key, at, action }` and one text part.
- **Written without a model, once.** The text is the push's own words, or a fixed sentence in the
  athlete's language. `key` (« missed:2026-11-29 », « weekly:2026-11-23 »,
  « morning:2026-11-30 ») keeps a retry from doubling it. Posting never throws, so a push never
  fails because its message could not be kept. The morning message is written only when a
  proposal is waiting, and never on a test send.
- **Answerable.** The athlete replies in the inbox like in any conversation. Before the model sees
  the history, `inboxSafeHistory` puts a user turn first and joins the coach's consecutive messages,
  because Gemini and Claude both refuse a conversation that opens on the assistant.
- **Never lost to a client save.** `saveConversationMessages` keeps the stored inbox messages that
  the client's copy lacks (`keepInboxMessages`).
- **Unread on the iPhone.** `GET /api/v1/coach/inbox` returns `{ conversationId, recent }`: when
  the inbox messages came, newest first. The app compares them with the last time it showed the
  inbox (kept on the device), badges the Coach tab, opens the inbox when Coach is opened on an
  empty thread and something is new, and draws each message's action (« Rattraper ma semaine »,
  « Voir le bilan », « Voir la proposition »). The action opens what the push opens.
- **Pushes unchanged.** Each push keeps its destination; the inbox is the record, not a detour.

---

## Options considered

### Option A — An ordinary conversation marked by its first message (chosen)

- **Pros:**
  - no prod migration (prod migrations are applied by hand);
  - the chat route, history, saving and the iPhone thread work as they are;
  - the coach reads the moments as part of the thread.
- **Cons:**
  - read state lives on the device;
  - the inbox is found by a JSON query, not a column.

### Option B — `Conversation.kind` and `lastReadAt` columns

- **Pros:** explicit, and the read state follows the athlete across devices.
- **Cons:** a manual prod migration before the push (Prisma selects the columns). The coach lives
  on the iPhone only, so cross-device read state buys nothing today.

### Option C — A separate feed of insight cards (Bevel lot 5's idea)

- **Pros:** room for richer cards later.
- **Cons:** a new surface and a new model, and the athlete still cannot answer.

---

## Consequences

### Positive

- Every proactive moment can be answered in one tap or a sentence, and the coach has it in the
  thread.
- The Coach tab shows what is new.

### Negative

- An athlete with notifications off gets no inbox message: messages are written where the pushes
  are sent. Writing them independently of the push preferences is a later choice.
- Read state is per iPhone.

### Neutral

- The inbox appears in the conversation list like any other conversation, titled « Ton coach ».
