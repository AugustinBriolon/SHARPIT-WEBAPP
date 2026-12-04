# ADR-175: An FTP comes down only on a near-maximal effort

**Status:** Accepted
**Date:** 2026-12-04
**Author:** Augustin Briolon (with Claude Code)
**Related:** ADR-012 (bidirectional threshold revision, amended here for FTP), ADR-157 (guided
threshold tests), ADR-174 (a Strava ride is scored from its power, against this FTP)

---

## Context

The athlete's FTP read 170 W. They had tested it over a year earlier and asked whether the value
had moved by itself (2026-12-04). It had, three times, each time on a proposal they accepted:
207 W until August, 188 W on 2026-10-20, 170 W on 2026-11-15, every snapshot `estimated`.

The estimate is the best ride of the last 120 days times a duration factor (ADR-012). The athlete
rides endurance on a home trainer: as harder rides left the window the best one got lower, and
the proposal followed. The 170 W came from one hour at 175 W held at 133 bpm, 69 % of a 194 bpm
maximum. Every ride behind the earlier values was held between 123 and 144 bpm. None was a
measure of what the athlete can hold; each was a floor.

A floor under the current value carries no information about it. The bound of 5 % per revision
(2026-11-15) slowed the fall without stopping it: the next proposals would have read 161, then 153. Meanwhile a 75-minute ride at 112 bpm read "tempo" on power, and its load, scored against
the FTP since ADR-174, read half again too high.

`assessFtpConfidence` already tells a floor from a verified effort (mean heart rate over the
effort at 85 % of maximum or more) and feeds the plan prompt. The proposal did not read it.

## Decision

The FTP proposal reads that confidence. An estimate above the current FTP is proposed whole, as
before. An estimate below it is proposed only when the effort behind it is `verified`, and then by
the bounded step of 5 %. Without a heart rate on the effort, or without a maximum heart rate on the
profile, nothing shows the effort was maximal and the FTP stays.

An FTP therefore comes down by three paths only: a near-maximal effort in the window, a guided
test (ADR-157), or the athlete's own entry.

Run pace and swim speed are unchanged: ADR-012's case for lowering a stale-fast pace stands, and
the athlete did not report it.

## Options considered

### Option A — A floor never lowers; a verified effort may (chosen)

- Uses the evidence already computed for the plan; one rule, one reader more.
- A real loss of fitness shows as a hard effort at lower power, which is exactly what `verified`
  reads.
- An athlete who never rides hard keeps a possibly stale-high FTP until they test. The plan prompt
  already asks for a test when the FTP is a floor.

### Option B — Keep the 5 % step alone

- Already shipped; the fall continues, five points at a time, on no evidence.

### Option C — Take the best effort over a longer window

- Delays the same fall by the length of the window; ADR-012 measured why a lifetime envelope
  is wrong.

### Option D — Model FTP from sub-maximal rides (power to heart-rate ratio)

- The method a coach would reach for next, and the only one that could lower an FTP without a hard
  effort. Needs a per-athlete calibration that one athlete's data cannot validate today.

## Consequences

- An FTP already lowered by floors is not restored by this rule: it only stops falling. The
  athlete's own value is a matter of their profile.
- The preview reads one activity stream more per call (the effort behind the estimate).
- Replayed on the athlete's history, no proposal of the last five months would have been made:
  no bike effort since April was held above 144 bpm.
