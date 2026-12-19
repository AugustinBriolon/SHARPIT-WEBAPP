# ADR-215: A photo joined to a coach question is read and never stored

**Status:** Accepted
**Date:** 2026-12-19
**Author:** Augustin Briolon (with Claude Code)
**Related:** ADR-077 (coach budget), ADR-125 (storage and GDPR audit), ADR-156 (the server finishes and saves the answer); iOS `Features/Coach/CLAUDE.md` (« The + joins what words cannot »)

---

## Context

The iPhone composer's « + » listed the same starting points as the lines over the box, twice
reworded. The athlete asked what the « + » brings that a question cannot: as in ChatGPT, content —
a photo of a meal, of a sore spot, of a watch's screen. The chat route accepted text only, and its
size limit (300 000 characters a request) refused any picture.

A photo raises three costs a sentence does not: storage (a conversation is one JSON column,
~200 KB a picture), privacy (pictures of a body or a plate, kept for as long as the thread), and
model spend (a client that resends its thread pays for every earlier picture again).

## Decision

1. **A photo travels as an AI SDK file part** carrying a `data:image/jpeg|png;base64,…` URL, on the
   question it belongs to. `convertToModelMessages` hands it to the model as is; the coach model
   and its empty-answer fallback both read images.
2. **It is never stored.** `sanitizeConversationMessages` — the one door to the `Conversation`
   column, for the route's own save and for a client's — replaces every image part by a
   `{ type: 'data-photo' }` marker (`withoutPhotoBytes`). A question that was only a photo gets
   `(photo)` as words, since a user turn with nothing in it is refused by providers.
3. **Only the question being answered carries bytes** (`withLatestPhotosOnly`): earlier ones are
   reduced to their marker before the model call. Later turns know a photo by what the coach
   said of it, which the prompt states.
4. **Limits, measured apart from the words:** two photos a question, 600 000 characters each
   (~450 KB), JPEG or PNG, data URLs only — never a remote address the server would fetch. Past
   them the request is `too-large` (413), before any model work.
5. **The prompt gains « Photo jointe »:** say what is seen in a sentence, then answer with the
   athlete's data; a meal is estimated in ranges; a body part is described, never diagnosed, and
   any doubt sends to a doctor or a physio.

## Consequences

- No migration, no new column, no new env var. An app that sends no photo is untouched.
- A thread reopened shows « Photo » where the picture was; it cannot be shown again. Accepted:
  the picture served its question.
- Photos reach the AI provider behind the same consent as the rest of the coach (ADR-097's
  guard). The iPhone's privacy manifest declares photos, and its camera purpose string says a
  photo sent to the coach leaves the device. **App Privacy in App Store Connect and the privacy
  policy must name photos before the next App Store submission.**
- Proof: `coach-chat-photos.test.ts` — 2 000 random threads, no byte of a photo in what is
  stored; the model receives a file part this turn and words alone afterwards.

## Amendment (2026-12-19): cost guards and the meal photo

A review before shipping found what a picture could cost with nothing to stop it, and « Décrire
un repas » now reads a photo too (`POST /api/v1/food-log/describe`, `photo` beside `description`:
one inline JPEG, same 600 000 characters, read for the request and never stored).

**What is capped, per athlete**

| Cap                                      | Limit     | Answer past it                             |
| ---------------------------------------- | --------- | ------------------------------------------ |
| Coach turns carrying a photo             | 20 / 24 h | 429 « Pose ta question sans photo. »       |
| Describe requests carrying a photo       | 20 / 24 h | 429 « Décris ton repas en quelques mots. » |
| Describe requests, burst (any kind)      | 3 / 20 s  | 429, generic                               |
| Describe requests, sustained (as before) | 20 / 1 h  | 429, generic                               |
| Chain-menu web searches per describe     | 2         | none: the other foods keep the estimate    |
| Chain-menu web searches, photo alone     | 0         | none: a stored menu item still matches     |

The photo caps are read last and only for a request that carries a photo, so a request refused
for another reason never spends one. Both fail closed, as the other AI limiters do.

**What a worst day costs, in calls.** 20 coach turns with a photo, each one model attempt plus at
most the one empty-answer retry, all inside the coach's dollar budget (ADR-077). 20 meal photos,
each one vision call at `low` reasoning, plus at most 2 menu searches when the athlete's words
name a chain: 20 vision calls and at most 40 searches. Words alone stay at 20 describes an hour,
each with at most 2 searches; before this cap one description could fan out into 64 searches
(8 dishes × 8 foods), and a logo in a picture could have started them without a word typed.

**The describe route still has no dollar budget.** The rolling budget counts `coach` rows only,
and the `meal` ledger is not a base for one yet: a call that times out or fails its schema is
billed and not recorded, a failover is recorded as the default model, and the search fee is not a
token. The caps bound the spend instead, because every call they count is itself bounded: 2 000
characters of words, one photo of 600 000 characters, 8 dishes of 8 foods out, `low` reasoning,
2 searches. A budget read from `meal` rows comes after the ledger records failed calls.

**Other guards added with it**

- **Every file part is checked, not only images.** `photosAreAcceptable` is an allowlist over all
  `file` parts of the question (a PDF, audio, « Image/jpeg », a remote URL → 413), and
  `withoutPhotoBytes` stores no file at all: an image leaves its marker, anything else nothing.
- **Telemetry off for food inputs.** Both model calls of the food path (`food-describe`,
  `food-menu-search`) set `recordInputs: false, recordOutputs: false`, as the chat does (ADR-117):
  a meal's words and photo never reach the tracing provider. `food-describe.test.ts` reads the
  folder's sources and fails on a model call without it. Errors are logged by name and message,
  never whole: a gateway error carries the request body.
- **A photo with no food is a 422**, not a 500: the result schema accepts zero dishes.
- **The request's signal reaches the model**, so an athlete who left stops paying for the answer.
- **A photo turn is not planning by a keyword** (« ajoute ce repas », « sur ma montre »), and the
  coach's `logFoods` passes the same energy plausibility gate as describe before linking a food.
- **The describe prompt stays one constant** with a fixed « Photo » paragraph; what changes per
  request is in the user turn. A chain's `brand` is set only when the athlete's words name it.

No migration, no new env var (the limiters use the existing Upstash keys).
