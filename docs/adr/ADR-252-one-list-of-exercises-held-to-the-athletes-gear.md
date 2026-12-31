# ADR-252: One list of exercises, held to the athlete's gear

- **Status**: Accepted
- **Date**: 2026-12-31
- **Deciders**: SHARPIT team
- **Related**: amends ADR-199 (equipment was only told to the coach), ADR-232 (programmes in a session), ADR-233 (the strength engine)

## Context

An athlete with dumbbells, bands and rings, no barbell and no bench, asked the coach twice to take the barbell out of a session. The third version read « Développé épaules avec haltères avec haltères fly » and « Tirage horizontal aux anneaux (Rowing) aux anneaux », and the app drew a barbell, a bench or a pulley for five of its eleven exercises.

- **The coach had no list to choose in.** Its exercise search lost its data with the first Garmin integration on 2026-10-20 and answered nothing since: twenty searches out of twenty. It made names up and called them official.
- **The gear was only told to it.** Nothing read a session before it was saved, and a question about one session did not carry the gear at all.
- **It could not see the session it changed**: a planned session reached it as a title and a length, so it rewrote the exercises blind and lost some.
- **A label led to a picture whatever the gear.** « Rowing haltère », which the engine itself writes, was stored as the barbell row.

## Decision

1. **`exercise-library.json` is the one list**: a name, the gear it takes, its movement and its picture. The engine writes from it; its options no longer carry their own gear.
2. **The coach receives the names its athlete can do**, already filtered, in every question about training. The search tool is gone.
3. **A session is held to it before the athlete is asked.** An unknown name or missing gear goes back to the coach with the nearest names it may use. What passes takes the library's name, picture and movement.
4. **A picture never contradicts the gear a label states.** No picture is better than a wrong one.
5. **What stays outside the list**: a programme's exercises (ADR-232), and those the athlete picked themself in a session being changed. Programmes leave out what the athlete has no gear for.
6. **The gym opens for one session** (`atGym`) when the athlete's own words say so (`saysGym`): left to the model, a barbell asked for at home opened it. An athlete who never described their gear is refused nothing.
7. **A planned strength session is given with its exercises**, their sets, loads, rests and pairs, for the coach to change only what is asked.
8. **What the athlete is shown is what is saved**: the call is refined before its card is drawn (`refineStrengthInput`), since the model adds stray characters to names.

## Evidence

The same request on a throwaway athlete with that gear, Gemini 3 Flash, eight runs: every session kept its movements, with library names and the gear owned. Asked for a barbell bench press at home, the coach is refused and asks where the session takes place.

## Consequences

- Positive: a name, its gear and its picture cannot disagree; a test holds every entry to it.
- Negative: an exercise missing from the list cannot be written by the coach until it is added, here and in the app's `scripts/exercise-motions.py`.
- The list costs the prompt up to about a thousand tokens, and saves the searches.
- An audit now calls a session too long 15 % past its time, instead of 30 %.

## Alternatives Considered

- **Feeding the search tool again**: the model may still not call it, or write something else after.
- **Cleaning the names after the fact**: it hides the wrong exercise instead of refusing it.
- **An enum in the tool's schema**: Gemini refuses large schemas (ADR-236), and the list depends on the athlete.
