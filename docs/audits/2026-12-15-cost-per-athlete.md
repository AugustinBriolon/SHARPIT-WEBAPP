# Cost per athlete and break-even — 2026-12-15

Read from prod `/admin` (ADR-104 per-athlete AI cost, last 30 days) and the bills in
`packages/app/src/lib/admin/business-costs.ts` (ADR-197). Non-binding: it informs the Pro price, the
coach budget (ADR-169) and the Free tier.

## What one athlete costs

|                                                                       | 30 days                            |
| --------------------------------------------------------------------- | ---------------------------------- |
| The one real Pro athlete (the founder, daily user of the coach)       | **4,80 $** of AI                   |
| Each of the 9 Free accounts with an AI call (sign-up week, ADR-193)   | 0,01–0,03 $, **≈ 0,12 $ together** |
| 17 other accounts (mostly `guest_…` created 13–14 Dec, tests)         | 0 $                                |
| Fixed bills (Apple Developer 8,25 $; Vercel and Neon left out, below) | **8,25 $**                         |

Since ADR-196 a Free athlete's compliance and week figures cost no model call: the Free tier is now
nearly free to run. The AI is the only cost that grows with athletes.

## What one Pro athlete brings in

App Store price without the 20 % VAT, minus Apple's commission, at 1,08 $/€:

| Plan                        | Apple 30 % (today) | Apple 15 % (Small Business Program) |
| --------------------------- | ------------------ | ----------------------------------- |
| Monthly, 12,99 €            | 8,18 $             | 9,94 $                              |
| Yearly, 99,99 € (per month) | 5,25 $             | 6,37 $                              |

## Margin and break-even

A Pro athlete's margin is what they bring in minus their own AI. Break-even is the number of Pro
athletes whose margins cover the fixed bills and the Free AI (31,37 $).

| Pro athlete using the AI like…                                                         | Monthly 30 %         | Yearly 30 %          | Monthly 15 %        | Yearly 15 %          |
| -------------------------------------------------------------------------------------- | -------------------- | -------------------- | ------------------- | -------------------- |
| the founder (4,80 $)                                                                   | +3,38 $ → **10 Pro** | +0,45 $ → **70 Pro** | +5,14 $ → **7 Pro** | +1,57 $ → **20 Pro** |
| up to the coach budget (≈ 8,50 $: 7,50 $ of coach at 0,25 $/day + ≈ 1 $ of background) | −0,32 $ → never      | −3,25 $ → never      | +1,44 $ → 22 Pro    | −2,13 $ → never      |

## Where the Pro athlete's 4,80 $ goes

Read on the new `/admin` the same afternoon (30 days, every athlete):

| Feature          | Calls | Cost   |
| ---------------- | ----- | ------ |
| Morning briefing | 359   | 2,82 $ |
| Coach questions  | 100   | 1,02 $ |
| Session analyses | 153   | 1,00 $ |
| Generated plans  | 3     | 0,03 $ |

The briefing is 58 % of the bill, and almost all of it is from before ADR-168 (2026-12-02): the
daily bars fall from that day, and the briefing has run 2,9 times a day since (checked 2026-12-14).
At 0,0079 $ a call that is ≈ 0,70 $ a month. **A founder-like Pro athlete now costs ≈ 2,70 $ a
month** (coach 1,02 $ + analyses 1,00 $ + briefing 0,70 $), which leaves a margin on every plan,
the yearly one at 30 % included (5,25 − 2,70 = +2,55 $).

The coach, the only feature with a ceiling, is a fifth of the cost: 100 questions in 30 days,
3 a day on average, 0,0102 $ each, against a ceiling of 0,25 $ (≈ 25 questions) a day.

1. **The yearly plan looked thin only because of the old briefing.** On the raw 30 days (4,80 $)
   a yearly Pro at 30 % leaves 0,45 $; at today's ≈ 2,70 $ it leaves 2,55 $, and break-even falls
   from 70 to 13 yearly Pro (from 10 to 6 monthly). One at the coach ceiling still loses money.
2. **The Small Business Program matters more than any prompt cut.** Going from 30 % to 15 % adds
   1,12–1,76 $ per Pro and month, more than a heavy athlete's briefing and analyses together.
   Enrolment was submitted on 2026-12-08, still unanswered.
3. **Tightening the coach would cost UX and save little.** The heaviest real athlete asks 3 questions
   a day for 1 $ a month; the ceiling is not what drives the bill. The risk below is a theoretical
   athlete at the ceiling every day, not observed use.
4. **The coach budget can cost more than a Pro pays.** 0,25 $ a day (ADR-169) allows ~7,50 $ a
   month of coach, above a yearly Pro's 5,25–6,37 $. Few athletes will reach it, but nothing stops one
   who does. Levers, for the owner to choose: lower the daily budget (0,15 $/day ≈ 4,50 $/month keeps
   every plan positive at 15 %), budget per month instead of per day, or accept the risk until there
   are real Pro athletes to measure.
5. **One real athlete is not a sample.** The founder is likely a heavy user; the mean of real Pro
   athletes will replace this row on `/admin` as they arrive.

## Not measured

- The AI cost split by feature and by day: the new `/admin` section shows it once deployed; the
  totals above come from the per-athlete column, read before it.
- Vercel and Neon were dropped from the fixed bills on 2026-12-15 at the operator's request; the
  3 $ Neon was an estimate, not a bill. Neon goes
  back only with its invoice amount. With 8,25 $ fixed, break-even at the steady 2,70 $ AI per Pro
  is 2 Pro on the monthly plan and 4 on the yearly (the 6 and 13 above assumed 31,25 $).
