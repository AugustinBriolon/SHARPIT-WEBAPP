# Latency and offline audit

**Date:** 2026-12-16
**Scope:** `api.sharpit.app`, the iOS app's network layer, « Remplir ma semaine ».
**Decisions taken from it:** [ADR-198](../adr/ADR-198-a-generation-says-where-it-is-and-a-food-entry-is-stored-once.md),
iOS ADR-0070 (offline writes), iOS ADR-0071 (the week's view).

## Sources

- Vercel function metrics, production, 9–16 December, 5,451 requests, per route and start type.
- A CPU profile of the state refresh on the local database (1,012 activities).
- The code of every iOS write and poll.

Sentry and Neon's connectors answered 503 during the audit: no trace and no SQL plan was read.
Almost all of this traffic is one athlete's. No measure was taken on an iPhone: no hang, hitch or
launch time below.

## What production says

| Case                     | Share | p75      |
| ------------------------ | ----- | -------- |
| Function already running | 79 %  | 463 ms   |
| Cold start               | 14 %  | 2,317 ms |
| Prewarmed                | 7 %   | 2,334 ms |

Most reads take 30 to 150 ms once the function runs. The slow ones, function running:

| Route                       | p50                            | CPU p50   | Who waits                                        |
| --------------------------- | ------------------------------ | --------- | ------------------------------------------------ |
| `POST /v1/sync`             | 5,456 ms                       | 4,330 ms  | nobody directly; today's figures arrive after it |
| `POST /v1/wellness-checkin` | 3,446 ms                       | 928 ms    | nobody directly; the verdict arrives after it    |
| `GET /v1/goals`             | 2,506 ms (all starts, 7 calls) | not split | covered by the kept answer                       |
| `POST /v1/health-samples`   | 1,374 ms                       | 200 ms    | background                                       |
| `GET /v1/today`             | 759 ms                         | 300 ms    | covered by the kept answer                       |
| `GET /v1/effort`            | 525 ms                         | 220 ms    | the Effort page                                  |

A cold start costs about 1.5 s whatever the route, of which 0.5 to 0.6 s is CPU.

## Findings

| #   | Finding                                                                       | Effect                                                                          | State                                                  |
| --- | ----------------------------------------------------------------------------- | ------------------------------------------------------------------------------- | ------------------------------------------------------ |
| 1   | iOS answered polls from a 15 s memory since 30 November                       | A week being written, or a coach answer being recovered, stood still up to 15 s | Fixed                                                  |
| 2   | Drafts were sent without a date and filtered out by the app                   | No session ever showed while the week was written                               | Fixed                                                  |
| 3   | The « reading » steps ran on a 3 s timer                                      | Said things that were not true                                                  | Fixed for the week; remains in « Ajuster le planning » |
| 4   | A late draft could put a finished week back to « running »                    | An endless wait                                                                 | Fixed                                                  |
| 5   | A write gave up after 7 s without a network, or when the app closed           | The change was lost                                                             | Fixed for the daily writes                             |
| 6   | A food sent again after a lost answer was stored twice                        | Duplicate entries                                                               | Fixed                                                  |
| 7   | A check-in sent the day after was filed under the day it was sent             | Wrong day                                                                       | Fixed                                                  |
| 8   | Each read of the load analysed again every session without a heart-rate drift | CPU on sync, check-in and Today                                                 | Fixed                                                  |
| 9   | A date formatter was built for each date                                      | 40 µs instead of 4 µs                                                           | Fixed                                                  |
| 10  | Every route loaded the demo seed, the deletion code and the English catalogue | Slower cold starts                                                              | Fixed, small gain                                      |

## Measured before and after, locally

| Measure                                                                     | Before   | After    |
| --------------------------------------------------------------------------- | -------- | -------- |
| Reading 55 days of sessions, 17 of them with a one-hour stream and no drift | 220 ms   | 15 ms    |
| Code loaded by `GET /v1/pro` on a cold start                                | 3,990 KB | 2,345 KB |
| CPU to load that route                                                      | 131 ms   | 111 ms   |
| Code loaded by `GET /v1/today`                                              | 5,227 KB | 5,200 KB |

Finding 10 was expected to matter more. It saves 10 to 15 % of the load on the light routes and
nothing on Today. Most of a cold start is spent outside our code's loading.

## Not done

- **Cold starts.** The app opens about ten routes at launch, each able to start cold. One launch route
  would cut them. The kept answers hide the wait today, so it is not urgent.
- **iPhone measures.** Launch, hangs and scroll hitches need Instruments on a device.
- **`POST /mcp`** holds 60 s connections open on cold starts. It costs memory, and no athlete waits.
- **Creations offline** (a session, an activity, a goal) need an id chosen by the app, as food now has.

## How to check it held

Compare with the tables above a week after deployment:

```bash
vercel metrics vercel.function_invocation.response_time_ms -a p50 --group-by route --group-by functionStartType --prod -s 7d --cwd apps/api
```

`POST /v1/sync` and `POST /v1/wellness-checkin` are the two expected to fall.
