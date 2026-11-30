# ADR-154: The coach asks with tappable answers

**Status:** Accepted
**Date:** 2026-11-30
**Author:** Augustin Briolon (with Claude Code)
**Related:** ADR-111 (display tools), ADR-153 (post-session question), positioning 2026-10-02
(F1 « Rattraper ma semaine »), `research/competitive-gap-roadmap.md` item 2

---

## Context

When the coach lacks a piece of information (time available this week, a day taken, how a pain
is), it either guesses or asks in prose, and the athlete has to type the answer. On a phone, at the
moment a week falls apart, typing is where a replan stalls. RestOrTrain's coach sends
`ask_questions` chunks drawn as tappable choices; SharpIt's coach had no such shape.

The question has two homes:

- the **coach chat**, a tool-calling conversation (ADR-111 display tools, drawn by the iPhone only:
  the web has no chat UI);
- **« Ajuster le planning »** (`/api/v1/coach/adapt`), a single structured generation that returns
  changes. This is where « Rattraper ma semaine » and the post-session follow-up (ADR-153) land.
  The roadmap item assumed the catch-up went through the chat. It does not.

---

## Decision

One card shape for both homes: `coachQuestionsSchema` in `coach-cards.ts`, made of 1 or 2
questions, each with 2 to 4 short answers written in the athlete's voice. A question or an answer
given twice is refused (`coachQuestionsProblem`).

### In the chat

- A display tool `askQuestions` draws the card; like `presentWorkout`, it ends the turn
  (`drewCoachCard`). It is available in every intent scope.
- The prompt asks for it when a missing fact changes the answer. It is never for something the
  context already holds, and never together with `suggestFollowUps` or a proposal awaiting
  approval.
- The iPhone draws it as the follow-ups are drawn: lines split by hairlines, the picked one
  checked. One question sends its answer on the tap. Two send « question answer », one line each,
  once both are picked. Only the thread's last answer can be answered.

### In « Ajuster le planning »

- The generation schema gains an optional `questions`. When it is set, `changes` is empty and the
  summary says why the coach asks.
- The request gains `answers` (`[{ question, answer }]`, at most 2). The prompt lists them, and
  `adaptQuestionsToAsk` drops any question once answers were sent, so the coach asks at most once
  per adjustment.
- The iPhone store gains an `asking` phase. Picking every answer runs the adjustment again with
  them. « Passer » sends « Je préfère ne pas répondre » for each question, so a question with no
  fitting answer never blocks the athlete.

---

## Options considered

### Option A — One card schema, a chat tool and an optional field on the adjustment (chosen)

- **Pros:** one contract for both homes, with one fixture shared by the web and the iPhone. The
  chat reuses ADR-111's display-tool path (validated by zod, the turn ends). The adjustment stays
  a single structured call, so the safety Gate and the decision records are unchanged.
- **Cons:** the model decides whether to ask. It may never ask, or ask too often. The traces have
  to show which.

### Option B — Fixed questions before every catch-up, chosen by the app

- **Pros:** deterministic and measurable; costs no model call.
- **Cons:** two taps on every catch-up, including when the context already says enough. The
  questions cannot follow what actually changed (a pain or a trip).

### Option C — Route « Rattraper ma semaine » through the chat

- **Pros:** one conversational flow.
- **Cons:** it loses the adjustment's batch apply and its Gate-checked rows, and rewrites a flow
  that works.

---

## Consequences

### Positive

- The athlete answers a missing fact in one tap, in the chat and in the catch-up.
- The adjustment asks at most once, then proposes. A skip still gets a proposal.

### Negative

- An extra model round trip when the adjustment asks (about 20–30 s each, the adjustment's usual
  latency).
- The web draws neither: it has no chat UI and no adapter UI.

### Neutral

- The roadmap's drop criterion holds: if `CoachTurnTrace` shows the model never calls
  `askQuestions`, or the adjustment never returns questions, without forcing, drop the prompt
  lines.
