# ADR-156: A coach answer outlives its connection

**Status:** Accepted
**Date:** 2026-11-30
**Author:** Augustin Briolon (with Claude Code)
**Related:** ADR-056 (coach stability), ADR-057 (server-owned conversations), ADR-155 (coach inbox),
`research/competitive-gap-roadmap.md` item 4

---

## Context

The chat route ran the model on the request's abort signal (`req.signal`). Any end of the
connection stopped the answer:

- the network dropping;
- the iPhone sending the app to the background;
- a tunnel or a lift.

`onEnd` then saved what had arrived, so the athlete came back to half an answer, or to « La
réponse n'a pas abouti ». The coupling was deliberate: wrapping the stream in `after()` had kept
the generation running after the athlete's Stop, and saved an answer they had cancelled. But it
made a dropped connection and a Stop the same thing.

RestOrTrain's coach returns a `stream_id`, and the client replays from `Last-Event-ID` after a
drop. SharpIt already saves the turn server-side (ADR-057), so the full answer only has to be
_finished_ and _read back_, not replayed token by token.

---

## Decision

In a stored conversation, with Redis available, the answer is tied to the athlete's Stop, not to
the connection.

- **Server.** `turnLifetime` marks the turn running in Redis
  (`coach:turn:running:<conversationId>`, 330 s). The model runs on `turnStopSignal`, which reads
  `coach:turn:stop:<conversationId>` every 1.5 s, instead of `req.signal`. `after()` keeps the
  function alive until the answer is saved. « Running » is cleared only after the save, so a
  client that sees « not running » finds the whole answer in the conversation. Without a
  conversation (the legacy `{ messages }` body) or without Redis (local development), the turn
  still ends with its request.
- **Route.** `GET /api/v1/coach/turn?conversationId=` returns `{ running }`.
  `DELETE /api/v1/coach/turn?conversationId=` is the Stop. Both check that the conversation is
  the athlete's.
- **iPhone.**
  - Stop calls the DELETE, then cancels its stream as before.
  - A stream cut by anything other than a Stop (a network or transport error) turns into
    « Le coach termine sa réponse »: the app reads `running` every 2 s, for up to 300 s, then
    reloads the conversation and shows the answer.
  - An error the server reported inside the stream (`CoachChatError`) is still said at once:
    that answer failed, it was not cut.

---

## Options considered

### Option A — Finish server-side, read the saved answer back (chosen)

- **Pros:**
  - reuses ADR-057's server-owned save;
  - a few Redis keys and two small endpoints;
  - holds on Vercel, where a second request cannot attach to the first one's stream.
- **Cons:**
  - the words do not keep streaming after a cut: the answer appears whole once it is done;
  - the Stop is no longer instant: up to 1.5 s plus the Redis round trip.

### Option B — Resumable SSE with `Last-Event-ID` replay

- **Pros:** the words go on streaming after a reconnect, as RestOrTrain does.
- **Cons:** every chunk would have to be stored in Redis and replayed from a second invocation
  (Upstash cost per chunk, ordering, TTL). It is a lot of moving parts for a turn that lasts
  2–20 s, and the saved conversation already holds the result.

### Option C — Keep aborting on disconnect (status quo)

- **Pros:** nothing to build.
- **Cons:** every cut is a lost answer, which costs trust at the moment of doubt.

---

## Consequences

### Positive

- A dropped network or an app sent to the background no longer loses the answer. It is saved,
  and the athlete sees it once back.
- The trace records an aborted turn only when the athlete stopped it.

### Negative

- A turn the athlete leaves still runs to its end and costs its tokens. This was already true of
  a turn whose stream ended normally.
- A Redis outage during a turn leaves no way to stop it early; it ends at the answer's end or at
  the 300 s limit.

### Neutral

- The roadmap's drop criterion (« cut turns < 1 % ») could not be measured from here, because
  production reads are the owner's. Compare `[coach-chat] aborted` log lines before and after.
