# ADR-231: A declared pain must be real

- **Status**: Accepted
- **Date**: 2026-12-25
- **Deciders**: SHARPIT team
- **Related**: ADR-068 (zones), ADR-089 (limits), ADR-232

## Context

A pain changes the plan: it removes sessions, exercises and load. Its title, place and note were free text, checked for length only. Anything typed there was followed, printed in the coach's prompt, and matched to the body by substring: « courbature » protected the neck and « maintenant » the hand.

## Decision

1. A title must name a body part, a feeling or an injury, in French or English, spelling slips forgiven. A place must be one of the body's. A note must be made of words. Anything else is refused with 422 and one plain sentence.
2. Only words that change are judged. A zone written before this rule stays editable, and its pain can still be followed up.
3. `POST /api/v1/sensitive-zones/reading` reads a text and answers its place, side, kind and corrected spelling. The form fills itself and the athlete keeps the last word. No model is called and nothing is stored.
4. Regions are matched by whole words, in both languages.
5. Zone titles and notes enter the generation prompt between ⟦ ⟧, like every other text an athlete writes.

## Consequences

- An odd but real complaint that names no known word is refused. The message gives an example, and the body can always be touched instead.
- A made-up pain written with real words is still accepted: words can be checked, not a body.
- App versions already installed show their generic error for a refusal.
