# ADR-264: A day is judged by what was written, and by the athlete's own goals

- **Status:** Accepted
- **Date:** 2027-01-01

## Context

The coach read a day of 1,100 kcal as an « energy deficit ». It was written in part: three main meals held an entry, one of them a single juice, so it was sent as complete. The same reading held the athlete to our protein band although they had set a goal of their own, which was never sent. In athletes, intake logged by hand falls [19 % under](https://www.mdpi.com/2072-6643/9/12/1313) what was spent, on average: even a day written whole is a minimum.

## Decision

1. **A day is `partial`** when a main meal is missing, or when its energy is under 75 % of the budget with no meal skipped on purpose.
2. **From a partial day only « reached » is concluded.** Short of a target, neither the target nor the gap is given to the model, nor the energy balance, the fibre floor or the count of protein doses. What the model is not given it cannot say.
3. **The athlete's own protein and carbohydrate goals come first**, the published band only without one.
4. **The protein band is 1.4–2.0 g/kg a day and 0.25 g/kg a meal** ([ISSN 2017](https://pubmed.ncbi.nlm.nih.gov/28642676/)), instead of 1.6–2.2 and 0.3.
5. **A partial day is never `off_track`**: the tone is brought down to `watch` in code, not only in the prompt.
6. **The headline holds 60 characters**, the width of the row that shows it.

## Consequences

- The facts version goes to 2: a past reading is written again when its day is opened.
- A day truly eaten at under 75 % of the budget, with no meal marked as skipped, is read as partial. We would rather miss a deficit than invent one.
- A goal set low is respected: the coach does not argue with it.
