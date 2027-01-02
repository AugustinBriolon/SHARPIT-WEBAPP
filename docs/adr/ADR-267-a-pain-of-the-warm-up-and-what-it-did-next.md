# ADR-267: A reading can be of the warm-up, and says what the pain did next

**Status:** Accepted
**Date:** 2027-01-02
**Author:** Augustin Briolon (with Claude Code)
**Related:** extends ADR-214 (said moments); ADR-068 (zone strategies); iOS ADR 0133

---

## Context

An athlete felt a light pain while mobilising before a run, and nothing once running. None of the
four moments said so, and the next question, « Ta séance : pareil, adaptée, arrêtée », read as a
question about the pain. The word they could add was stored and shown, and read by nobody: the coach
received a zone's severity and trend, never a reading's comment.

## Decision

- `PainMoment` gains `WARM_UP`. The warm-up is part of the session: the next-morning check and the
  « above 5 » alarm read it as they read `DURING`.
- `PhysicalCheckin` gains `course` (`GONE`, `STAYED`, `ROSE`), nullable: what a pain felt at the
  warm-up or during the session did next. Additive migration, no row rewritten.
- A reading whose pain is `GONE` and that gives no impact leaves the zone's impact at `NONE`: it held
  nothing back, and the app no longer asks. Severity still decides alone from 5/10.
- `STAYED` and `ROSE` change no rule. The athlete is then asked what the session became, and that
  answer is what the strategy reads.
- The coach's context carries each open zone's readings of the last seven days, three at most: date,
  moment, severity, course and the athlete's words, quoted as athlete text.

## Alternatives considered

- **Easing the strategy further when a pain leaves with warming up.** In tendinopathies such a pain
  can come back up to 24 hours later, and nothing equivalent was found for sciatica. The next
  morning's reading stays the judge.

## Consequences

- The app version already installed shows no moment for a `WARM_UP` reading; nothing else changes.
- The comment of a reading now enters the coach's prompt, within the limits ADR-089 set.
