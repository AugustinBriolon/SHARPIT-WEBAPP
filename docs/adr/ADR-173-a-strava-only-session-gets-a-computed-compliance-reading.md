# ADR-173: A Strava-only session gets a computed compliance reading

**Status:** Accepted
**Date:** 2026-12-03
**Author:** Augustin Briolon (with Claude Code)
**Related:** ADR-126 (Strava-only activities never reach an AI model, amended here), ADR-036
(compliance analysis runs in the background), ADR-097 (coaching is Pro)

---

## Context

The compliance reading of a session (score, verdict, remarks) is written by a model. A session
known from Strava alone may not reach one (ADR-126), so it had no reading at all: the athlete read
« Non analysée : reçue de Strava seul ». Every Zwift ride of the one real athlete is in that case —
Garmin does not forward a ride Zwift uploaded (checked again on 2026-12-03: nothing but a daily
summary was pushed in the hours after that day's ride), Zwift's partner API is closed until spring
2027, and the athlete refused a manual file import and a relay through a third service.

Strava's API Policy (effective 2026-06-01, read on 2026-12-03) forbids using Strava Data, and
"any data derived from" it, "in connection with the development, training, evaluation, or
operation of any AI Application" (§5.3), "even if a user … consents" (§5.10). So neither the raw
figures nor a digest computed from them may enter a prompt. It does not forbid arithmetic: §5.4
targets processing "in an aggregated, de-identified, or anonymized manner", and SHARPIT already
computes load and time in zones from these sessions for the athlete who rode them.

## Decision

1. **A Strava-only session's compliance is computed, never written by a model**
   (`computeSessionCompliance`). `analyzePlannedSession` returns it where it used to return
   nothing; no prompt is built and no call is made.
2. **Three readings, each 0-100, averaged:** duration against the planned one (1.5 points per
   percent off), work found in the power series against the prescribed work (same scale), and
   intensity — the work's against its prescribed target, else the whole session's normalized power
   over FTP against its kind's band — at 4 points per point of FTP off.
3. **The verdict follows fixed thresholds:** more than 15 % off in duration reads shorter or
   longer; else more than 5 points of FTP off reads harder or easier; else as planned.
4. **The copy is fixed sentences** in the athlete's language, and its last remark says the score
   is computed and why.
5. **Nothing computed from a Strava-only session enters a prompt.** The coach's context, the
   weekly review and the narrative keep leaving these sessions out (ADR-126 unchanged there).
6. The reading is asked for like any other: the manual request no longer refuses a Strava-only
   session, and the retry list includes them.

## Options considered

- **Send a computed digest to the model instead of the raw data.** Rejected: §5.3 names derived
  data.
- **Leave these sessions unread.** Rejected: it is the athlete's only bike training.
- **Computed reading (chosen).** No model, the plan's own numbers; less nuanced than the coach's,
  and said so on the reading itself.

## Consequences

- A Zwift ride arrives by Strava with its series and now carries a compliance score without any
  step from the athlete.
- A session with no planned duration, no power and no intensity gets no reading.
- Bands are for cycling power; a Strava-only run or swim is read on its duration alone.
- Open: §5.4's reach over per-athlete computed output, and §6.2's seven-day cache limit, are
  Strava's to interpret. A written answer from Strava would settle both.

## Verification

- Unit tests on the scoring, the verdicts and the copy; `analyzePlannedSession` returns a reading
  for a Strava-only session with the model mock never called.
- On the athlete's three unread Zwift rides in production (FTP 170): tempo 75 min at 77 % of FTP,
  endurance 75 min at 61 %, recovery 45 min at 46 % — each inside its duration and band.
