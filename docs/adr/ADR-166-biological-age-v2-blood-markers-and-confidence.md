# ADR-166: Biological age v2 — VO₂max, PhenoAge from blood markers, resting HR, and a confidence

**Status:** Accepted (2026-12-01)
**Date:** 2026-12-01
**Author:** Augustin Briolon (with Claude Code)
**Supersedes:** extends [ADR-045](./ADR-045-biological-age-method.md) (its v1 method stays the base)

---

## Context

ADR-045 ships a fitness age from VO₂max alone and defers resting HR, HRV and body-fat
adjustments to a v2, each capped ± 2 years and ± 5 in total, each needing a published source.
Since ADR-128 the athlete can store blood tests. Bevel's help centre (knowledge/research) weighs
blood data by the age of the test; we borrow that idea, not its numbers. The rule of ADR-045
stands: a training estimate, never a diagnosis — no medical wording in any server copy.

## Decision

1. **Base: VO₂max fitness age** (ADR-045 v1, unchanged; VO₂max ≤ 90 days).
2. **PhenoAge from the latest blood test of the last 365 days**, when it holds all nine markers
   of Levine's Phenotypic Age — Levine ME et al., _An epigenetic biomarker of aging for lifespan
   and healthspan_, Aging 2018;10(4):573–591, Table 1; Gompertz constants as reproduced by Liu Z
   et al., PLoS Med 2018;15(12):e1002718:

   `xb = −19.907 − 0.0336·albumin + 0.0095·creatinine + 0.1953·glucose + 0.0954·ln(CRP) − 0.0120·lymph% + 0.0268·MCV + 0.3306·RDW + 0.00188·ALP + 0.0554·WBC + 0.0804·age`
   `PhenoAge = 141.50225 + ln(−0.00553 · ln(1 − M)) / 0.090165`, `M = 1 − exp(−eˣᵇ · (e^{120γ} − 1)/γ)`, γ = 0.0076927.

   | Formula input | Formula unit | Catalog key (unit)                       | Conversion              |
   | ------------- | ------------ | ---------------------------------------- | ----------------------- |
   | Albumin       | g/L          | `albumin` (g/L) — **added**              | none                    |
   | Creatinine    | µmol/L       | `creatinine` (mg/L)                      | × 1000 / 113.12         |
   | Glucose       | mmol/L       | `glucose_fasting` (g/L)                  | × 1000 / 180.156        |
   | CRP           | mg/dL (ln)   | `crp` (mg/L) — **added**                 | ÷ 10                    |
   | Lymphocyte %  | %            | `lymphocytes`, `white_blood_cells` (G/L) | lymphocytes ÷ WBC × 100 |
   | MCV           | fL           | `mcv` (fL)                               | none                    |
   | RDW           | %            | `rdw` (%)                                | none                    |
   | ALP           | U/L          | `alkaline_phosphatase` (U/L)             | none                    |
   | WBC           | 10³/µL       | `white_blood_cells` (G/L)                | none (1 G/L = 10³/µL)   |

   Albumin (LOINC 1751-7) and CRP (LOINC 1988-5) were not in the ADR-128 catalog; they are added
   in the units French labs print. Age is the exact chronological age in years. A marker missing,
   or stored in another unit, means no PhenoAge: the result lists the missing catalog keys
   (`missingBloodMarkers`) so the app can say what to ask the lab for.

3. **Blend by test age.** Blood weight `w` = 0.5 up to 90 days, then linear to 0 at 365 days;
   the fitness age takes `1 − w`. Without a usable VO₂max, PhenoAge alone gives the age (weight 1).
   Without both, no estimate.
4. **Resting HR adjustment** (the only one in v2): 14-day median of `DailyHealth.restingHr`,
   at least 7 readings. Norm: mean resting pulse of healthy US adults, NHANES 1999–2008 —
   Ostchega Y et al., _Resting pulse rate reference data for children, adolescents, and adults:
   United States, 1999–2008_, National Health Statistics Reports no. 41, 2011, Tables 2–3: men
   71 bpm (70 at 60–79), women 76 bpm under 40 and 73 from 40. Years per bpm: all-cause mortality
   RR 1.09 per 10 bpm (Zhang D et al., CMAJ 2016;188(3):E53–E63, meta-analysis of 46 cohorts),
   converted with PhenoAge's own Gompertz rate: ln(1.09) / 0.090165 / 10 ≈ 0.096 year per bpm.
   Capped ± 2 years; all adjustments together ± 5. Never an estimate from resting HR alone.
5. **Not added:** HRV and body fat. No population norm by age and sex with a mortality effect
   size was found that is solid enough for consumer-wearable RMSSD or scale body-fat %; they stay
   out until one is.
6. **Confidence** 0–1: the best base input's own confidence — VO₂max 0.9 (≤ 30 days) / 0.6
   (≤ 90 days) as in v1; PhenoAge 0.6 × freshness (`w / 0.5`) — plus 0.05 per further input
   used, at most 0.95. Band: high ≥ 0.8, medium ≥ 0.5, low below. VO₂max alone keeps v1's values.
7. **Payload** (additive; old apps keep decoding): `method: 'fitness+phenoage-v2'`; `inputs`
   keeps v1's values only; new `confidenceBand`, `contributions[]` (`key` vo2max | phenoAge |
   restingHr, `years` signed vs the exact chronological age — for an adjustment, the years added —,
   `weight`, `asOf`), `missingBloodMarkers[]`. `years` = round(age + Σ weight·years + adjustments).
8. **Privacy and cost.** Both overviews read one row (latest test ≥ now − 365 days) through
   `queries/blood-tests` (ADR-128 boundary list extended to the two loaders), in parallel with
   the other reads; the sealed results are decrypted only inside the Pro estimate. Pro gating
   (`biologicalAgeAccess`) is unchanged.

## Consequences

- An athlete with a full recent blood panel gets an estimate even without VO₂max.
- The iOS import must map albumin and CRP to the new catalog keys for PhenoAge to run.
- PhenoAge was fitted on NHANES III; trained athletes may sit off its population. Weight ≤ 0.5
  while a VO₂max exists keeps fitness at the core, as ADR-045 intended.
