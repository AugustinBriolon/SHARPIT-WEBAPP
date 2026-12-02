# Coach prompt cache: what a reorder would buy (2026-12-02)

Point-in-time audit. Question: would reordering the coach's system prompt (stable rules first,
volatile context last) raise the prompt-cache hit rate and lower the cost of a question?

**Answer: no. The prompt is not reordered.** The cache already hits when it can; the misses come
from the time between questions, not from the order of the prompt.

## What a coach turn weighs

Production, November 2026, 76 Gemini turns (`CoachTurnTrace`): 23 600 input tokens a turn on
average, 39 % read from the cache, about 0.010 $ a question.

| Part                    | Size                              |
| ----------------------- | --------------------------------- |
| Rules (`SYSTEM_PROMPT`) | 20 000 characters, ≈ 5 500 tokens |
| Athlete context         | 11 000 to 18 000 characters       |
| Tool schemas, all 21    | 35 500 characters, ≈ 8 000 tokens |
| History and extra steps | the rest, ≈ 5 000 tokens          |

Three tools carry 57 % of the schema weight because each repeats the strength and endurance
prescriptions (≈ 6 300 characters): `createPlannedSession`, `updatePlannedSession`,
`presentWorkout`. The traces show the prescriptions are used: 25 of 41 updates and 17 of 18
creations pass one.

## Where the cache hits, in production

| Since the previous turn | Same intent | Turns | Cached |
| ----------------------- | ----------- | ----- | ------ |
| under 5 minutes         | yes         | 32    | 71 %   |
| under 5 minutes         | no          | 13    | 26 %   |
| 5 to 60 minutes         | any         | 9     | 19 %   |
| over an hour            | any         | 22    | 17 %   |

Of the 32 close same-intent turns, 28 sent a system prompt identical to the previous turn's
(79 % cached). Three of the four others cached nothing; what had changed was « Déjà planifié »
(twice, after the coach itself edited the plan), the agenda, and the durable memory.

## Probe on the model

16 billed calls on the local `dev-athlete` (no Garmin data, ADR-103), `google/gemini-3-flash`
through the gateway, same settings as the chat route, six seconds apart, three trials each.

| Variant                                                        | Cached           |
| -------------------------------------------------------------- | ---------------- |
| Identical request                                              | 89 %, 89 %, 89 % |
| One line appended at the end of the system prompt              | 0 %, 0 %, 0 %    |
| Context changed right after the rules                          | 0 %, 0 %, 0 %    |
| Rules alone as system, context moved to the first message      | 0 %, 0 %, 0 %    |
| Same system prompt, another tool set (first call, then repeat) | 0 %, 84 %, 84 %  |

The hit is all or nothing on the system string and the tool set: a shared prefix of 20 000
characters of rules earns nothing once a later character differs. Moving the context out of the
system prompt does not share the rules across athletes either.

## Consequences

- Reordering sections cannot help: within a burst the system prompt is already identical 28 times
  out of 32, and between athletes nothing is shared whatever the order.
- 31 of 76 turns come more than five minutes after the previous one and find the cache cold. No
  prompt change fixes that.
- An intent change (planning ↔ general, mostly) changes the agenda block or the tool set and
  misses: 13 turns. Making both scopes send the same system prompt would move about 180 000
  tokens a month to the cache price, about 0.08 $ a month for this athlete. Not done: it trades a
  calendar read on every general question, or a move of the agenda into the messages, for cents.
- Guard to keep: nothing that moves between two turns (a clock time, a counter) may enter the
  system prompt. A comment in `packages/server/src/lib/ai/index.ts` says so.

## What would lower the cost of a question

Only size, and each option changes what the model is sent, so each needs a behavioural evaluation
with model calls before shipping:

- one prescription description instead of three copies;
- rules for strength and mobility sessions sent only when the turn can write a session
  (≈ 1 100 tokens, but planning and general, 65 of 76 turns, both can);
- a lighter `general` scope without the session-writing tools (3 of 17 general turns wrote one).

At 0.010 $ a question and 25 questions a day for Pro (ADR-169), none is urgent.

## Tried and not kept: field descriptions stated once

The smallest cut that removes no information: `updatePlannedSession` kept every field, type, enum
and its validation, and lost only the nested field descriptions of `strengthPrescription` and
`endurancePrescription`, which `createPlannedSession` carries word for word in the same request.

Evaluated on the local `dev-athlete`, `google/gemini-3-flash`, 8 planning questions (create,
present and update a strength, run, swim and bike session), 2 trials, the whole set run twice
before and twice after: 64 billed calls.

|                                         | Before (2 runs) | After (2 runs)  |
| --------------------------------------- | --------------- | --------------- |
| Input tokens, single-step turn          | 15 890          | 15 170 (−4.5 %) |
| Invalid tool calls, of 34 session calls | 0 and 2         | 0 and 2         |
| Session calls carrying a prescription   | 14 and 16       | 13 and 16       |
| Turns with prose before the card, of 16 | 12 and 11       | 3 and 7         |
| « Modifie ma séance de course… », prose | 4 of 4          | 0 of 4          |

The result is inconclusive, and the change was not kept. The saving is 4.5 % of the input, about
0.0004 $ a question. The calls stayed as well formed. The one difference is prose before the card,
and it is fragile: it rests on one question (4 of 4, then 0 of 4), and in the first run after the
change two questions answered through tools that were not touched lost their prose too, so part of
the gap is the model's own variance (the unchanged code gave 0, then 2, invalid calls). A possible
loss of the sentence that explains an update, against a saving nobody would see, is not worth
shipping. The cause was not isolated (the schema reached the model through `jsonSchema` instead of
zod, and the tool description gained a sentence).

What it shows: 16 turns a run cannot settle a difference this small, and a cut in the tool schemas
must be judged on the prose as well as on the call.

## Limits

- One athlete's traffic. With many athletes the share of cold turns should stay the same, since
  nothing is shared between athletes.
- Explicit (paid-storage) caching was not tested; a cached block would have to hold more than
  about five coach turns an hour to pay for itself at list prices, which was not verified.
- The cache probe ran once, on one day, on one model.
- The evaluation covers session tools on one seeded athlete; 16 turns a run is a small sample,
  which is why it was run twice on each side.
