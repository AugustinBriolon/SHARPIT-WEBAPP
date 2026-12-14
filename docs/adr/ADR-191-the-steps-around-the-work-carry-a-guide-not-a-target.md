# ADR-191: The steps around the work carry a guide, not a target, and the score is read on the work

**Status:** Accepted  
**Date:** 2026-12-14  
**Author:** Augustin Briolon  
**Supersedes:** N/A — revises decision 1 of [ADR-020](ADR-020-readable-easy-bands.md) for the screen, keeps it for the watch

---

## Context

[ADR-020](ADR-020-readable-easy-bands.md) removed every target from warm-ups, recoveries, rests and cool-downs, because a band on a watch was noise and alerts on easy work made athletes switch guidance off. The watch problem was real. The side effect was that the athlete's screen showed nothing on those steps: an athlete who asked to be coached got no answer to "how easy is easy?".

The founder's tempo run of 2026-12-09 shows the cost in the raw stream. The plan was 15 min warm-up · 20 min tempo · 10 min cool-down. The warm-up was fine (~6:10/km, HR ~140). The cool-down never happened: the last minutes ran at 4:10–5:00/km with HR 156–165, and the run stopped at 40 min instead of 45. Nothing on the step said what a cool-down should feel like.

The session score had the opposite problem. The computed reading (ADR-173) and the run guard (ADR-183) compare the whole session's duration with the plan at 1.5 points per percent. A skipped 10-minute cool-down on a 75-minute ride cost about 20 points and could flip the verdict to SHORTER, although the work had been done exactly. The analysis model was never given the structured steps, so it could not separate the work from its edges.

---

## Decision

1. **An unguided easy step carries a guide: a ceiling and a feel.** The guide has no band.
   - Warm-up: the ceiling is the top of the endurance band. Swim uses recovery, because swim bands sit within seconds of CSS. The feel is RPE 2–4, building up gradually.
   - Recovery and cool-down: the ceiling is the top of the recovery band. The feel is RPE 1–2.
   - Strides (a warm-up step of 60 s or less, or 50 m or less): no ceiling, because they are meant to be fast. The feel is RPE 7–8.
   - Without a threshold the ceiling is null, and the feel still shows.
2. **The watch still gets an OPEN target** (ADR-020 decision 1 stands on the device). The guide travels as step text, so the athlete can read it and nothing alerts.
3. **The screen marks a guide as a guide.** It is outlined and labelled « Repère », in slate. A target is a filled capsule.
4. **The score is read on the work.**
   - The analysis gets the steps, each tagged `[TRAVAIL]` or `[bord]` with its target or guide.
   - At least 80 % of the score comes from the work.
   - A slower edge is never penalised.
   - An edge counts only for its presence and for clearly exceeding its ceiling: a warm-up too fast, recoveries too fast, or a cool-down run at work pace.
   - A cut cool-down costs at most 5 points and never yields SHORTER on its own.
   - In the computed readings, the minutes missing from a timed cool-down count at a third.

---

## Rationale

**Why a ceiling rather than a band.** On easy work only one side matters. Going slower is harmless. Going faster spends what the main set needs, delays recovery between reps, and stops the heart rate from coming down. A band invites the athlete to hold a range nobody needs to hold. A ceiling names the one bound worth respecting.

**Why the feel leads.** At low intensity, pace and power drift with terrain, heat, wind and fatigue far more than the effort does. Borg CR-10 tracks internal load, and session-RPE (Foster) is the field's standard for it. The number backs the feel up; it does not replace it.

**Why a cool-down weighs little.** The evidence that an active cool-down improves next-day performance or reduces soreness is weak (Van Hooren & Peake, 2018). It is worth doing and worth a remark, but it is not the session. A warm-up matters more, mostly through what it prevents. A warm-up that is too hard before quality work is the edge error worth flagging.

**Why the work carries the score.** The prescription exists for the work. A score that moves more on whether the athlete jogged ten easy minutes at the end than on whether they held 20 minutes at tempo measures the wrong thing.

---

## Alternatives Considered

### Alternative 1: give the edges an easy band again, scored like the work

This is what the request first asked for. Rejected for the watch, because ADR-020 showed the band is unreadable there and alerts on it get guidance switched off. Rejected for the score, because penalising a slower warm-up punishes the safe behaviour.

### Alternative 2: score every step by coverage × adherence (ADR-019)

This is the right long-term shape, but it needs a per-step segmentation of the stream that does not exist yet. The weighting decided here is what ADR-019 would apply to no-target steps (coverage only), approximated with the data available today.

### Alternative 3: heart-rate ceilings on the edges

HR lags by a minute or two on short steps and drifts with heat. Pace and power are what the screen and the watch already show. The HR ceiling stays a possible addition for athletes without a threshold pace or FTP.

---

## Consequences

- Every existing plan shows guides at once: they are derived when the plan is read, nothing is stored, and no migration is needed.
- The guides on the screen, the watch text and the analysis come from one function (`stepGuide`), so the three cannot drift apart.
- Brick legs list their steps, work and edges, in the brick analysis too: each leg is read on its work.
- To check: a blind comparison of scores with a coach's grading on real sessions, and the score's correlation with session RPE. The validation section of the change note lists this.
