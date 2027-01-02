# ADR-266: The weekly review draws its week

- **Status:** Accepted
- **Date:** 2027-01-02

## Context

The weekly review is a text written on Sunday evening with the figures it was written from ([ADR-196](./ADR-196-computed-readings-when-no-model-may-run.md)). The app's new page (SHARPIT-APP ADR 0132) draws the week itself: what was done each day, and the night that followed. A stored review cannot give it: Sunday's night is slept after the text is written, and older reviews never had their days.

Its text also misled. It compared the load with the week before only: on 27 December 2026 it told the athlete their load had halved, after a double week, when it stood 16 % under their usual. It listed a rounded shoulder among what to watch, which its own programme says needs no fixing while nothing hurts.

## Decision

1. **`week` stands beside `review`** in `GET /api/v1/coach/weekly-review`, worked out at each read, so it covers past weeks and a night read late. It is the week of the review, else the one asked for by `date`, else the last one over.
2. **Each day carries the night after it**, filed by the database on the next morning.
3. **A day's load is the Core's**; its sessions share it by their own estimate, so the blocks add up to the day.
4. **What is usual is the median of the eight weeks before** that held something, four at least. One race does not move it.
5. **Two highlights at most**, computed: the best kept session, the one furthest from its plan, then bedtimes within half an hour. The app writes the words.
6. **The coach is given the usual week**, no longer the one before, and never lists a posture as something to watch.

## Consequences

- Nothing stored changes; old reviews keep their text. Apps before it ignore `week`.
- A week that cannot be read gives `null`, and the review still comes.
- The web page still shows the week before's load.
