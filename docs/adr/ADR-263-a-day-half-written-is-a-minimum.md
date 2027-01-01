# ADR-263: A day half written is a minimum

- **Status:** Accepted
- **Date:** 2027-01-01

## Context

The page of the meals becomes a plate on which each food logged takes its place (SHARPIT-APP ADR 0126). Its athlete logged 47 days in all, few of them whole, and the page told such a day it was « 800 kcal short ». In athletes, intake logged by hand falls [19 % under](https://www.mdpi.com/2072-6643/9/12/1313) what was spent, on average. What was written is a minimum, not a verdict.

The plate also offers the foods the athlete comes back to, and a calendar of their days. The server gave the last foods logged, in order of time, and 14 days.

## Decision

1. **`usual` in `GET /api/v1/food-log`**: up to six foods logged three times or more in 90 days, the most often first, each with its last weight.
2. **`weeks` in `GET /api/v1/nutrition`**: a day each from the Monday four weeks before, null where nothing was logged.
3. **`fullDays`**: the average energy of days with three meals or more over 180 days, null under five of them. Days half written never enter it.
4. **`history` keeps its 14 days**: shipped apps title it « your two weeks ».

## Consequences

- One grouped read more on each route, both on `(athleteId, date)` or the athlete's own entries.
- Foods typed without a product have no card of their own, so they are never usual.
