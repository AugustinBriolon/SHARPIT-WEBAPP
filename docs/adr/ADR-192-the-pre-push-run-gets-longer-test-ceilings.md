# ADR-192: The pre-push run gets longer test ceilings, the other runs keep theirs

**Status:** Accepted  
**Date:** 2026-12-14  
**Author:** Augustin Briolon  
**Related:** the pre-push hook (`scripts/ci/pre-push.sh`) is the CI that guards deploys

---

## Context

On 2026-12-14, five pushes in a row were refused by the pre-push hook. Each time a different test failed: hub proxy, coach-discuss, MCP tools-list, current-athlete, renpho, coach adapt and coach plan. Every one of them passed when run alone. Each was the first test or hook of its file to pay a cold import of a large module graph. The Mac was running simulators and parallel sessions at a load of 150–250, and pre-push runs every package's suite at once with four workers each. Under those conditions the import alone ran past the 30 s test ceiling and the 40 s hook ceiling.

Fixing those tests one by one (importing at collection, warming in `beforeAll`) moved the failure to the next file with the same pattern. Waiting for the load to drop worked, but it blocked deploys for up to an hour.

---

## Decision

The pre-push run sets `SHARPIT_PRE_PUSH=1`. Every package's Vitest config takes its ceilings through `testTimeouts()` (`vitest.timeouts.mjs` at the root), which multiplies both ceilings by four when that variable is set. A ceiling written on a test or a hook overrides the config's, so it goes through `prePushRoom(ms)` from `@sharpit/shared/test-timeouts`, the same rule.

| Package             | Ceilings elsewhere (test / hook) | Ceilings in pre-push (test / hook) |
| ------------------- | -------------------------------- | ---------------------------------- |
| `packages/server`   | 60 s / 40 s                      | 240 s / 160 s                      |
| Every other package | 15 s / 20 s                      | 60 s / 80 s                        |

GitHub's CI and local runs do not set the variable and keep the current ceilings.

---

## Rationale

The pre-push run happens on the one machine whose load nothing controls. GitHub's runner and a local `vitest` run are the places where a slow test means slow code, so they keep the strict ceilings and still catch it. The factor applies one multiplier to each package's own ceilings, so the ratios between packages stay as each package chose them.

---

## Alternatives Considered

- **Raise the ceilings everywhere.** One line per config. Rejected: a slow test would no longer be caught anywhere.
- **Fewer workers in pre-push.** It lowers the contention, but the whole run takes longer even on an idle Mac, and it does not help when the load comes from outside the run.
- **Keep fixing tests one by one.** These are still good fixes where they were made, but there are dozens of files with a first in-test import.

---

## Consequences

- A test that hangs in pre-push takes up to four times longer to fail there.
- A new package's Vitest config must go through `testTimeouts()`, or its tests keep the plain ceilings in pre-push.
- A timeout written on a test or hook must go through `prePushRoom()`, or it caps that test in pre-push: the first push after the change failed on one such 60 s hook.

## Amendment, 2026-12-27

The test ceiling of `packages/server` goes from 30 s to 60 s. The sweeps of the week engine (ADR-240) write thousands of weeks each, and GitHub's runners differ: the engine code took 18 to 23 s on two runs and 29 to 37 s on two others. Two deployments were held back by the clock alone. The search was made lighter the same day; the ceiling still catches a test that doubles.
