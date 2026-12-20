# ADR-218: A first week starts from what the athlete does today

**Status:** Accepted
**Date:** 2026-12-20
**Author:** Augustin Briolon (with Claude Code)
**Related:** extends ADR-217 (a runner's week starts from the runs they ran) to every endurance sport and to athletes nothing recorded; ADR-207 (levels); ADR-201 (the week engine); iOS: the onboarding's « Où tu en es »

---

## Context

An athlete with no watch, no Strava, no Garmin and no Apple Health history has no load. The engine
read them as a cold start: 60 a session for the sessions declared, no ceiling, novice by default.
A person who had never run was given, for three sessions, a 50-minute tempo, a 40 and a 60-minute
run; a non-cyclist a 50-minute tempo ride and an 80-minute ride; a non-swimmer 45 minutes of tempo
in the pool. The onboarding never asked where the athlete was.

A label (« débutant », « confirmé ») would not have fixed it: people place themselves by who they
compare with, and a returning runner and a beginner both say « débutant » for different weeks. A
coach at intake asks for behaviour: how long you have practised, how often you went this month,
how long you can go today without stopping. The last one is a field test the athlete can answer
without a device.

## Decision

1. **The onboarding asks « Où tu en es » for each endurance sport the athlete chose** (run, bike,
   swim; a triathlete answers the three), right after the sports: since when (je débute, je
   reprends, moins d'un an, 1 à 3 ans, plus de 3 ans), sessions a week over the last four weeks
   (0–5+), and the longest they can go today without stopping (« Pas encore » to 2–3 h). Strength or
   mobility alone skips it. Stored in `AthleteProfile.trainingBackground` (Json, nullable, additive
   migration), `{ version: 1, sports: { run?, bike?, swim?: { span, sessionsPerWeek, continuousMin } } }`.
2. **One shape for what was recorded and what was said** (`sport-history.ts`): each sport's history
   holds sessions a week, the longest recent session, the usual length, the usual pace and whether
   there is a rhythm. A sport with recorded activities in twelve weeks is read from them; otherwise
   from the answer. Recorded beats said, sport by sport.
3. **The rules of ADR-217 hold for every sport**: no session more than a tenth past the longest held
   (Frandsen et al. 2025 for running; the same step bounds a ride and a swim); no intensity in a sport
   without a rhythm; when no sport has one, one session a week more than the athlete keeps, two at
   least.
4. **A runner who cannot hold twenty minutes runs a run-walk**: thirty minutes, five of walking on
   each side, bouts of half of what they hold (one minute to start, five at most) each followed by a
   walk of 1½–2 minutes — Couch-to-5K opens on sixty seconds of running and ninety of walking.
   Titled « Course · Marche-course 8 × 1′ ».
5. **The level comes from what was said when nothing was recorded**: novice until a practice of a
   year or more with two sessions a week of half an hour; advanced for over three years, four a week
   and an hour and a half held; intermediate between. Elite is never declared, only measured.

## Evidence

Baseline, three sessions declared, nothing recorded, before → after:

| Athlete                            | Before                         | After                                       |
| ---------------------------------- | ------------------------------ | ------------------------------------------- |
| Never ran                          | tempo 50 min, 40 min, 60 min   | 2 run-walks of 20 and 30 min, 1′ bouts      |
| Runner, 3+ years, 4 a week, 75 min | (same cold start for everyone) | a week with quality, no session past 80 min |

Proof (`sport-history.test.ts`), four invariants per week — every session within its sport's cap,
no intensity in a sport without a rhythm, no more sessions than the count when nothing has one, no
running bout past a run-walk's — and the Gate rejecting nothing:

- 4,500 declared athletes: six sport profiles (run, bike, swim, triathlon, run + strength,
  bike + swim) × five practice spans × five weekly rhythms × every continuous length × three asked
  rhythms: 0 broken.
- 2,100 recorded runners (ADR-217): 0 broken.
- The proof can fail: with the caps and the easing removed, the declared matrix reports 11,394
  broken invariants.
- Athletes with nothing said build the same week: the engine suite, the 4,320-week workflow matrix
  and the coach audit replay (10,233 checks, 76 misses) are unchanged.

## Consequences

- A beginner's first weeks are short and easy by design; they grow as sessions are recorded, since
  recorded beats said.
- The answer is asked once, at onboarding. It is not yet editable in Paramètres, and an athlete who
  links Strava later is read from Strava for the sports it covers.
- Not done: a pace or power zone from a declared race time or test; strength experience (a
  strength-only athlete keeps the load-based level); weekly minutes as their own ceiling; a
  progression plan across weeks (each week is built from the latest history, which carries it).
