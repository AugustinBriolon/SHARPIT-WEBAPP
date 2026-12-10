# ADR-189: Public calculators share the app's zone bounds

**Status:** Accepted
**Date:** 2026-12-11
**Author:** Augustin Briolon (with Claude Code)
**Related:** ADR-165 (heart-rate zone method), ADR-187 (SEO/GEO pillars and calculators)

---

## Context

The two calculators on `sharpit.app/outils` were the first product a visitor touches, and they
read as thin: one method, a bare table, no worked numbers. Worse, the heart-rate calculator
disagreed with the app: its zone 1 ran from 50 to 60 % of the reserve, while the app's runs from
rest to 60 %, and it offered Karvonen only where the app offers three methods (ADR-165). A visitor
who checked the tool against the app would see two answers from one company.

## Decision

- **One source for the bounds.** `packages/app/src/lib/training/hr-zone-bounds.ts` holds the zone
  names and the percentage bounds of the three methods. The app's activity analysis and the hub's
  calculator both read it, and the hub rounds a bound as the app does
  (`round(offset + ref × pct / 100)`).
- **The three methods, publicly.** % of max HR, heart-rate reserve (Karvonen) and threshold HR,
  each with the inputs it needs and how to measure them.
- **Show the work.** Each result can open « Voir le calcul »: every bound worked out with the
  person's own numbers, so it can be checked by hand.
- **Usable on the track.** The pace calculator adds repetition times (200 m to 2 000 m) where a
  coach would time them, never a kilometre, which is the pace itself.
- **Tested on published worked examples.** Tanaka (40 years → 180), Karvonen as ACSM computes the
  reserve, and the app's threshold bounds.

## Options considered

- **Shared bounds (chosen).** One small pure module; the tool cannot drift from the app.
- **Import the app's activity analysis into the hub.** It depends on Prisma's enums and stream
  code the hub does not need.
- **Keep separate tables, align them by hand.** They drifted once already.

## Consequences

- **Positive.** The public zones are the app's zones, to the beat. The page can say so.
- **Negative.** A change of bounds now moves the public pages too; that is the point, but the
  copy that quotes numbers (direct answer, FAQ) must be reread with it.
- **Neutral.** Zone 1 now starts at rest for the reserve and is open below for the other methods,
  as in the app.
