# Sensitive-zone thresholds: evidence and per-athlete computation (2026-12-04)

Review of the rules in SHARPIT-WEBAPP ADR-068, ADR-171 and ADR-178 against the literature.
Citations checked against abstracts and PubMed records, not full texts. Marked [unverified]:
cited from memory. To be reviewed by a physiotherapist before the values are treated as settled.

## Verdict per rule

| Rule in the code                                                                             | Evidence                                                                                                                                                                                                                                | Verdict                                               | Recommended                                                                                                                                                     |
| -------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| ≤2/10 = quiet; closing offered after 21 days (≥2 readings) or 14 days at 0                   | Pain-monitoring model: 0–2 safe (Thomeé 1997; Silbernagel 2007). No source for 21 days; Bern consensus: criteria, not time (Ardern 2016). One NRS reading has a detectable change of ~2 points (Childs 2005), so 2 readings is too few. | Partly                                                | Keep ≤2. Close on ≥3 readings, some after sessions that loaded the zone near pre-injury level, a minimum window by tissue, impact NONE/MILD. Bone stress: 0/10. |
| ≥5 protect, 3–4 moderate                                                                     | Model: 0–2 safe, 2–5 acceptable if back to baseline the next morning and not rising week to week, >5 high risk. Built for tendinopathy and patellofemoral pain. Bone stress rehab is pain-free (Warden 2014; Hoenig 2023).              | Partly (1 point more cautious; no next-morning check) | Green 0–2, amber 3–5 with next-morning check, red ≥6 or next-morning rise. Bone stress: red above 0.                                                            |
| Question cadence 3/5/8/14 days                                                               | No study on how often to ask. Practice: during, right after and next morning of each session that loads the zone, plus a weekly trend.                                                                                                  | No evidence                                           | Tie questions to sessions that load the zone, not to calendar days.                                                                                             |
| 42-day relapse watch                                                                         | Hamstring: more than half of recurrences in the first month (van der Horst 2016). Ankle sprain: risk raised about a year (Hubbard & Hicks-Little 2008; van Rijn 2008). Bone stress fracture: 12–14 weeks back to running (Hoenig 2023). | Partly (right for muscle only)                        | Window by tissue type, table below.                                                                                                                             |
| Posture/mobility: monthly question, upkeep after 28 quiet days, 1 corrective exercise a week | No consensus that posture causes pain (Swain 2020). ROM gains need ≥5 min/week per muscle group (Thomas 2018); lost within 4 weeks of stopping (Willy 2001); kept with 2–3 days/week (Rancour 2009).                                    | Cadence plausible; once a week too little             | Upkeep at 2–3 sessions a week. Frame posture as comfort and capacity, not injury prevention.                                                                    |
| Trend: slope over 5 readings, ≥1 point                                                       | 1 point is within measurement error (~2, Childs 2005). Meaningful: 2 points or 30 % (Farrar 2001; Salaffi 2004); IMMPACT 30 % moderate, 50 % substantial (Dworkin 2008).                                                                | Too sensitive                                         | Compare with the athlete's own threshold (below).                                                                                                               |
| Load after injury                                                                            | ACWR proposed for return to play (Blanch & Gabbett 2016); criticised as a statistical artefact (Impellizzeri 2020).                                                                                                                     | Weak                                                  | Guardrail only.                                                                                                                                                 |

## Per-athlete computation

**Noise and meaningful change** (readings while the zone is stable, n ≥ 4; else defaults):

- `σ = sqrt(Σ(x_k − x_{k−1})² / (2(n−1)))` — reading-to-reading noise
- `SDC = 2.77·σ` (default 2.0) — smallest change beyond noise
- `MCID = max(2, 0.30·baseline)`, baseline = median of the first 3 readings
- `worsen = max(1.5, min(MCID, SDC))` (a false alarm only costs a question)
- `improve = max(MCID, SDC)`, held over ≥2 readings
- Trend `Δ = least-squares slope (per day) × days spanned`; also worsening when a next-morning reading is ≥2 above that day's pre-session one.

**Windows by tissue** (body part + category → tissue):

| Tissue               | Examples                    | Min quiet window before closing          | Relapse watch                               |
| -------------------- | --------------------------- | ---------------------------------------- | ------------------------------------------- |
| Muscle               | hamstring, calf, quadriceps | 21 d (42 if impact was LIMITING/STOPPED) | 60 d (90 if STOPPED)                        |
| Tendon               | Achilles, patellar, gluteal | 42 d under full load                     | 180 d                                       |
| Ligament             | ankle, knee sprain          | 42 d                                     | 365 d, passive (react to new readings only) |
| Bone stress          | tibia, metatarsal, femur    | 0/10 for 28 d and progression done       | 180 d; high-risk site → see a doctor        |
| Joint / non-specific | back, patellofemoral knee   | 21 d                                     | 42 d (no evidence)                          |

Severity scaling for muscle and tendon (product heuristic): `window × (1 + 0.5·[peak ≥6]) × (1 + 0.5·[impact ≥ LIMITING])`.

**When to ask** (product rule; no evidence exists): amber or red → after each session that loads the zone, plus next morning. Green for under 4 weeks → after the week's first loading session (or every 7 days). Green and stable over 4 weeks → every 14 days. One step sooner when the trend says worsening.

**Load guardrail** (heuristic): while open, weekly load on the zone ≤ 1.3 × its 28-day chronic load; closing only once the 28-day zone load is back to ≥80 % of before. Otherwise « quiet » can mean « unloaded ».

## Gaps

- No study on question frequency; no relapse window for back pain, patellofemoral pain or posture.
- 21/28/42-day windows are anchored on healing phases, not validated.
- The pain-monitoring model is validated for tendinopathy and patellofemoral pain, not acute or bone injuries.
- Athletes' reading-to-reading variability is not studied; the σ formula is standard measurement statistics applied to one athlete.
- Not read in full: Thomeé 1997, Silbernagel 2007 (next-morning and week-to-week rules), exact times in Pollock 2016 and Hoenig 2023.

## References

Ardern 2016 Br J Sports Med 50:853 · Blanch & Gabbett 2016 Br J Sports Med 50:471 · Childs 2005 Spine 30:1331 ·
Dworkin 2008 J Pain 9:105 · Farrar 2001 Pain 94:149 · Gabbett 2016 Br J Sports Med 50:273 [unverified] ·
Hickey 2020 JOSPT 50:91 [unverified] · Hoenig 2023 Br J Sports Med 57:427 · Hubbard & Hicks-Little 2008 J Athl Train 43:523 ·
Impellizzeri 2020 IJSPP 15:907 · Järvinen 2005 Am J Sports Med 33:745 · Pollock 2016 Br J Sports Med 50:305 ·
Rancour 2009 J Strength Cond Res 23:2217 · Salaffi 2004 Eur J Pain 8:283 · Sharma & Maffulli 2005 JBJS Am 87:187 ·
Silbernagel 2007 Am J Sports Med 35:897 · Silbernagel & Crossley 2015 JOSPT 45:876 [unverified] · Swain 2020 J Biomech 102:109312 ·
Thomas 2018 Int J Sports Med 39:243 · Thomeé 1997 Phys Ther 77:1690 · van der Horst 2016 Sports Med 46:899 ·
van Rijn 2008 Am J Med 121:324 · Warden 2014 JOSPT 44:749 · Willy 2001 JOSPT 31:138
