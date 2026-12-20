# ADR-216: Three meal photos a week are free; a Pro photo is read against the day

**Status:** Accepted
**Date:** 2026-12-20
**Author:** Augustin Briolon (with Claude Code)
**Related:** amends ADR-097 (all AI is Pro) and ADR-215 (the meal photo and its caps); ADR-193 (a Free athlete keeps one week a month); ADR-065 (the Ciqual table in memory); ADR-096 (English at the boundary)

---

## Context

ADR-097 made every AI surface Pro, and ADR-215 shipped the meal photo behind that gate on
2026-12-19 with a cap of 20 photos per 24 hours, counted by a rate limiter. Two things were wrong
with that the day after.

- **A Free athlete could not try it.** ADR-193 already set the precedent: what the product does
  has to be used before it is bought, in a small amount with a known cost.
- **The cap was met after the shot.** The limiter counted every request, so a photo that failed,
  showed no meal or was refused still cost one, and the athlete learned the cap from a 429 once
  the picture was taken.

The owner's call on 2026-12-20: a limit must not lower the experience, Free gets a real taste,
Pro gets a clearly deeper read, and reliability is shown in the screen rather than claimed.

## Decision

1. **The allowance.** A Free athlete has 3 meal photos per rolling 7 days; Pro keeps 20 per
   rolling 24 hours. Describing a meal in words stays Pro: Free + `description` (alone or beside
   a photo) answers `403 { error, code: "pro_required" }`. The AI-processing consent is required
   of everyone. Photo alone is decided from the body as sent: a photo the schema refuses (too
   large, not a JPEG) answers 400, never the Pro refusal.
2. **Only a successful read counts.** `meal-photo-allowance.ts` keeps the instant of each
   successful read in a Redis sorted set (the limiter's Upstash store). The handler reserves one
   before the model call — one Lua script counts the window and adds the read only under the
   limit, so requests sent together cannot share the last photo — and gives it back on a model
   error, a photo with no meal (422) or a refusal. The window truly rolls, and `nextAt` is the
   exact instant the next photo opens. The `foodPhoto` limiter is removed.
3. **A limit never dead-ends.** `GET /api/v1/food-log/photo-quota` answers
   `{ tier, limit, remaining, window, nextAt }` and spends nothing, so the app knows the count
   before the camera opens. A describe with a photo answers the quota after the read
   (`photoQuota`). A spent allowance answers `429 { error, code: "photo_cap", photoQuota }`: the
   app shows a Free athlete the Pro teaser with the day the next photo opens, and offers a Pro
   athlete « Décrire en mots ».
4. **Every figure names its source, for everyone.** Each item carries
   `source: "ciqual" | "product" | "own" | "eaten" | "menu" | "estimate"`, from the tier the
   resolver matched. `match` and `product` are unchanged.
5. **What Pro adds on a photo read**, with no extra model call and no extra network call:
   - **« La lecture du coach »** (`meal-reading.ts`): one to three sentences from rules — the
     share of the day's energy and protein targets the meal covers, the protein left (or reached,
     or exceeded), and the meal's carbohydrates when a session starts within 4 hours or one was
     done less than 2 hours ago. « Done » is read from the linked activity's own start and
     duration, never from the planned time: a session done without a linked activity says
     nothing. Targets, the day's log and the day's sessions are loaded beside the food
     resolution. An unknown target is not mentioned; with nothing true to say, `reading` is
     omitted.
     The request carries no day, so the reading is about the athlete's present moment. **The app
     shows it only when the meal is logged on the athlete's today, and drops it once the eaten
     time is moved away from now**; for another day or another hour its sentences would be false.
   - **Refining by words or voice**: the same photo sent again with a `description` (« j'ai mangé
     la moitié », « c'est du riz complet »), which the describe prompt already lets correct the
     image. It spends one photo of the Pro allowance, as any successful photo read.
   - **Confidence per food** (`food-describe-confidence.ts`): `high` for a chain's own figure, or
     a table / personal food whose energy is within 25 kcal or a quarter of the model's estimate;
     `medium` for a match kept on the plausibility gate's tolerance (up to 1.6 times) and for any
     Open Food Facts hit; `low` for the model's own estimate. Below `high`, up to two
     `alternatives` come from the other Ciqual foods of the same in-memory search that pass the
     resolver's energy gate against the model's estimate (« riz » also finds raw rice at 352
     kcal, which is not the plate) — never Open Food Facts. Confidence is about which food it is and its figures per 100 g; the portion is
     the athlete's to check.
6. **Reliability is shown, never claimed against other apps.** The screen states the source of
   each figure and marks an estimate ≈; nothing is logged without the athlete's validation. One
   factual line carries it: « Chaque chiffre a sa source. Rien n'est enregistré sans toi. »

## Options considered

- **Count every request (ADR-215's limiter)** — one line, but a failed photo costs the athlete,
  and three a week would be spent on blurry shots. Rejected.
- **Read before, spend after success** — the first version. Requests sent together all read the
  same allowance, so three sent at once on the last photo were all read: five a week, not three.
  Rejected in review.
- **Reserve one atomically before the call and give it back on failure (chosen)** — the cap is
  the cap. A function killed between the two keeps a failed photo counted; accepted as rare.
- **A model-written reading** — warmer prose, one more paid call per photo, and figures nobody
  computed. Rejected: the reading's value is that every number in it is checkable.

## Consequences

- **Cost of a Free athlete, worst case:** 3 successful photo reads per rolling week — one vision
  call each at `low` reasoning — and 0 chain-menu web searches, since a photo without words pays
  for none (ADR-215). Failed reads are not counted by the allowance; they stay bounded by the
  describe limiters every request passes (3 per 20 s, 20 per hour). If failed photos from Free
  accounts show up in the `meal` usage rows, count attempts in a second, looser counter.
- **Pro is unchanged in volume** (20 per 24 h), and gentler: failures no longer count. The Pro
  additions cost three small database reads per photo and no model work.
- **Old app versions keep working.** Every addition is an optional field; a 429 still carries
  `error`. A Free athlete on an old version does not reach the route (the app gates the entry).
- **Fail closed.** When the allowance cannot be read (Upstash missing or failing) a photo is
  refused with 503, as the other AI limiters do; local development counts nothing.
- The counts of the removed `foodPhoto` limiter are not carried over: on the day of the deploy a
  Pro athlete's 24-hour count starts from zero.
- English copy for every new sentence is in `copy-en.json`.
- No migration, no new env var (the existing Upstash keys).

## How this is shown to hold

- `meal-photo-allowance.test.ts`: 2 000 random sequences of reads, failures and waits per tier —
  `remaining` never negative nor above the limit, a failure never spends, `nextAt` is the instant
  the oldest counted read leaves the window, and a photo opens at that millisecond; of three
  reserves sent together on the last photo, exactly one passes. The test store runs the script's
  steps in JavaScript: the Lua itself is not executed by the suite.
- `food-describe-confidence.test.ts`, `meal-reading.test.ts` (missing targets, nothing left,
  target exceeded, no session), `describe/handler.test.ts`, `photo-quota/handler.test.ts`,
  `translate-copy.test.ts`.
