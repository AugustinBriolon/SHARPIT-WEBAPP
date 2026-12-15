# Cost per athlete and break-even — 2026-12-15

Read from prod `/admin` (ADR-104 per-athlete AI cost, last 30 days) and the bills in
`packages/app/src/lib/admin/business-costs.ts` (ADR-197). Non-binding: it informs the Pro price, the
coach budget (ADR-169) and the Free tier.

## What one athlete costs

|                                                                         | 30 days                            |
| ----------------------------------------------------------------------- | ---------------------------------- |
| The one real Pro athlete (the founder, daily user of the coach)         | **4,80 $** of AI                   |
| Each of the 9 Free accounts with an AI call (sign-up week, ADR-193)     | 0,01–0,03 $, **≈ 0,12 $ together** |
| 17 other accounts (mostly `guest_…` created 13–14 Dec, tests)           | 0 $                                |
| Fixed bills (Vercel Pro 20 $, Neon compute 3 $, Apple Developer 8,25 $) | **31,25 $**                        |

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

## What it says

1. **The yearly plan is thin.** At today's 30 %, a yearly Pro who uses the coach like the founder
   leaves 0,45 $ a month; one at the coach budget loses 3,25 $. The monthly plan holds for a
   founder-like athlete, not at the ceiling.
2. **The Small Business Program matters more than any prompt cut.** Going from 30 % to 15 % adds
   1,12–1,76 $ per Pro and month, more than a heavy athlete's briefing and analyses together.
   Enrolment was submitted on 2026-12-08, still unanswered.
3. **The coach budget can cost more than a Pro pays.** 0,25 $ a day (ADR-169) allows ~7,50 $ a
   month of coach, above a yearly Pro's 5,25–6,37 $. Few athletes will reach it, but nothing stops one
   who does. Levers, for the owner to choose: lower the daily budget (0,15 $/day ≈ 4,50 $/month keeps
   every plan positive at 15 %), budget per month instead of per day, or accept the risk until there
   are real Pro athletes to measure.
4. **One real athlete is not a sample.** The founder is likely a heavy user; the mean of real Pro
   athletes will replace this row on `/admin` as they arrive.

## Not measured

- The AI cost split by feature and by day: the new `/admin` section shows it once deployed; the
  totals above come from the per-athlete column, read before it.
- Neon compute is the 2026-12-02 estimate (≈ 3 $), not this month's bill; Vercel may bill a second
  seat (≈ 1,33 $/day was seen in an export, unverified).
