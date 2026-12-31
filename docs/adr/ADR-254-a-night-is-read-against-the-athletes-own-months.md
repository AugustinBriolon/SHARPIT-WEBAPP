# ADR-254: A night is read against the athlete's own months

- **Status**: Accepted
- **Date**: 2027-01-01
- **Deciders**: SHARPIT team
- **Related**: ADR-040 (v1 projections), ADR-098 and ADR-140 (journal associations), ADR-221 (day series), ADR-223 (the heart through a day)

## Context

The Sommeil page gave a night's figures without saying which of them were unusual, and nothing on what goes with a good night. Other apps answer with a score and a percentage of impact; on this athlete's data one of them credits strength training with +13 %, where three months of nights show no difference in time asleep that chance could not give.

## Decision

1. **`GET /api/v1/sleep` carries a `reading`**, computed in `sleep-reading.ts` (pure): a month of eight measures, what weighs on sleep, and the heart from bed to wake. It is null when it cannot be read, and the night is served all the same.
2. **Usual is where eight of the athlete's own nights in ten fall**, over 91 days and from fourteen nights. Never a norm. The sleep debt alone is held to a level, an hour and a half over fourteen nights.
3. **What weighs is told in minutes of sleep**, for five things known without asking or already noted: bed before midnight, mobility, strength, cardio, sport after 18:00. Each day is read against the night after it, by the journal's own method: medians, the weekend and the slow trend taken out, spells instead of days, trips and illness left out.
4. **An effect is `isSure` only when it holds after the correction for testing several.** The others are sent too, as not sure yet.
5. **The time awake is the watch's own.** It was worked out as the sleep less its stages; the watch's sleep already leaves the waking out, so a night broken for 55 minutes read as 0.
6. **`/api/v1/body/series` serves five more measures of a night.** A bedtime of the evening is under zero, so a curve does not jump at midnight.

## Consequences

- Positive: a reading out of the ordinary is seen at a glance, and no effect is promised that the nights do not show.
- Negative: one more read of three months of nights at each opening.
- An association is not a cause: a late night may be short for the reason that made it late.

## Alternatives Considered

- **A score out of 100 and effects in percent**: a figure of ours moved by another figure of ours. Minutes slept can be checked.
- **Hiding what is not sure**: the athlete then wonders whether it was looked at.
