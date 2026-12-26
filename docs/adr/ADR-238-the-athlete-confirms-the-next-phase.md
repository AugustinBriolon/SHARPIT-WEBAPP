# ADR-238: The athlete confirms the next phase of a programme

- **Status**: Accepted
- **Date**: 2026-12-26
- **Deciders**: SHARPIT team
- **Related**: ADR-214, ADR-231, ADR-232

## Context

An unsigned, AI-assisted review of the thirty programmes came back. It is not the physiotherapist's review ADR-232 owes. Each of its remarks was checked against the programmes and against published sources before anything changed.

It pointed near a real fault: a phase moved on from the pain alone. What each phase asks the body to do (« walk 30 minutes », « 20 single-leg heel raises ») was written, folded away, and never asked. The last phase brings impact back.

## Decision

1. A week of quiet pain **opens** the next phase. The athlete **confirms** it, one step at a time, after reading what it takes. Their yes is kept in `PhysicalNote.programmePhase` (nullable) and cleared when the programme changes. A flare still steps back by itself, and a yes never goes further than the pain does.
2. The signs worth a consultation are shown with the urgent ones before starting, not folded.
3. Kept from the review, because a source or plain sense backs it:
   - Ankle: 30 seconds on one foot with **eyes open**. Eyes closed, healthy adults of 18 to 39 hold 15 seconds at their best of three (Springer 2007): the old gate stopped nearly everyone.
   - Patellar tendon: one isometric exercise, not two. The wall sit replaces the machine in the published protocol (Breda 2021), it does not add to it.
   - Shin and calf: painless hops **on one foot** before running (Stanford and Sanford protocols).
   - Hip, groin and heel: eating little, losing weight or irregular periods point at the bone.
   - Buttock stretch only if it helps: no controlled trial supports it. No fixed weekly percentage for loads. A clear cut of swimming volume rather than a precise half.
   - Achilles: morning stiffness is read too. This one rests on clinical practice; no source was read in full.
4. Refused:
   - Removing the jumps of the second shin phase: published protocols place two-footed jumps there, once walking and pressing the bone are painless.
   - Removing the five posture programmes: they already say the shape is normal and that exercise changes it little or not at all.
   - Fewer heavy exercises per session for the patellar tendon, no daily work for the Achilles: no source found asks for it.
   - Removing eyes-closed balance: unsupervised home balance training cut ankle sprain recurrences by a third in 522 athletes (Hupperets 2009). It stays an optional step, a wall within reach.
   - Red flags said to be missing that were already there (saddle numbness, clot, neck and hand signs).

## Consequences

- An app that cannot confirm stays in the first phase: safe, and only test builds are concerned.
- Programmes already started ask their question at the next opening.
- **The physiotherapist's review is still owed.** Most sources were read as abstracts or protocols, not in full.
