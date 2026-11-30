# ADR-162: A strength session is saved block by block, as done

**Status:** Accepted
**Date:** 2026-11-30
**Author:** Augustin Briolon (with Claude Code)
**Related:** ADR-151 (muscle freshness), ADR-158 (effort in words), `research/bevel-gap-roadmap.md` §5
item 3

---

## Context

The iPhone's guided strength session saved one `StrengthSet` row per exercise: the number of sets
done, at the reps and load of the **last** set. For example, a warm-up set at 40 kg followed by two
sets at 60 kg was stored as 3 × 60 kg. That overstated volume and muscle load, put a false figure in
the progression and the records, and made it impossible to mark a set as a warm-up, drop set or set
to failure (the roadmap's set types).

The schema already allows several rows for one exercise (`order`). The readers, however, assumed one
row per exercise:

- plan compliance matched planned and realized rows one to one;
- the exercise history took `last` from whichever row came first;
- the activity narrative counted rows as exercises;
- the coach context cut the list after five rows.

## Decision

- **iPhone.** `activityExercises()` saves one row per run of identical consecutive sets (same reps
  and load, or same hold), in the order done. The exercise's note goes on its first row; the effort
  word goes on every row of the exercise. Reopening a logged session reads the rows of one exercise
  as one block, with its sets numbered through.
- **Server.**
  - Strength compliance merges the rows of one exercise, on both the planned and the realized side,
    summing their work, before matching.
  - The exercise history reads rows newest first, then the last block first, so `last` is the block
    finished on. A day's blocks are listed in the order done.
  - The narrative counts distinct exercises.
  - The coach context groups blocks under their exercise, keeping five exercises rather than five
    rows.

## Options considered

### Option A — One row per run of identical sets (chosen)

- **Pros:**
  - True volume and load.
  - No migration.
  - Rows stay compact: three identical sets are still one row.
- **Cons:** Every reader that counts or matches rows has to group by exercise.

### Option B — One row per set

- **Pros:** The simplest model for set types later.
- **Cons:** Three to five times more rows, and the same reader changes.

### Option C — Keep one row and add a JSON list of sets

- **Pros:** Readers unchanged.
- **Cons:** A second source of truth, and volume would be computed two ways.

## Consequences

### Positive

- Volume, muscle freshness, the progression and the records read what was lifted.
- Set types (warm-up, drop set, failure) can now be added as a column on the row.

### Negative

- Sessions saved before keep their single collapsed row; they are not rewritten.

### Neutral

- The 50-row cap per activity now counts blocks, not exercises.
