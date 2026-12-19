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
