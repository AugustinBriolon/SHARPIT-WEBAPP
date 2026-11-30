/**
 * Levine's Phenotypic Age (ADR-166) from nine routine blood markers and age — Levine ME et al.,
 * « An epigenetic biomarker of aging for lifespan and healthspan », Aging 2018;10(4):573–591,
 * Table 1, with the Gompertz constants of its supplement as reproduced by Liu Z et al., PLoS Med
 * 2018;15(12):e1002718. Pure — no clock, no database.
 */

import { bloodMarker, type BloodMarkerKey } from '@sharpit/app/lib/blood-markers/catalog';

/** The catalog markers PhenoAge reads; the lymphocyte % is lymphocytes / white blood cells. */
export const PHENOAGE_MARKERS = [
  'albumin',
  'creatinine',
  'glucose_fasting',
  'crp',
  'lymphocytes',
  'white_blood_cells',
  'mcv',
  'rdw',
  'alkaline_phosphatase',
] as const satisfies readonly BloodMarkerKey[];

type PhenoAgeMarker = (typeof PHENOAGE_MARKERS)[number];

/** The markers in the units of Levine's Table 1. */
export type PhenoAgeBiomarkers = {
  albuminGL: number;
  creatinineUmolL: number;
  glucoseMmolL: number;
  crpMgDl: number;
  lymphocytePct: number;
  mcvFl: number;
  rdwPct: number;
  alkalinePhosphataseUL: number;
  wbcThousandPerUl: number;
};

const GLUCOSE_G_PER_MOL = 180.156;
const CREATININE_G_PER_MOL = 113.12;
const GAMMA = 0.0076927;

/** Years of Phenotypic Age; `ageYears` is the exact chronological age. */
export function phenoAge(markers: PhenoAgeBiomarkers, ageYears: number): number {
  const xb =
    -19.907 -
    0.0336 * markers.albuminGL +
    0.0095 * markers.creatinineUmolL +
    0.1953 * markers.glucoseMmolL +
    0.0954 * Math.log(markers.crpMgDl) -
    0.012 * markers.lymphocytePct +
    0.0268 * markers.mcvFl +
    0.3306 * markers.rdwPct +
    0.00188 * markers.alkalinePhosphataseUL +
    0.0554 * markers.wbcThousandPerUl +
    0.0804 * ageYears;
  // -ln(1 - M), M being the 10-year mortality score: written out so M ≈ 0 keeps its precision.
  const cumulativeHazard = (Math.exp(xb) * (Math.exp(120 * GAMMA) - 1)) / GAMMA;
  return 141.50225 + Math.log(0.00553 * cumulativeHazard) / 0.090165;
}

type MarkerValue = { markerKey: string; value: number; unit: string };

/**
 * Catalog results (French lab units) to Levine's units, or the markers still missing. A value
 * in another unit than the catalog's counts as missing — the validator refuses it anyway.
 */
export function phenoAgeBiomarkers(
  results: readonly MarkerValue[],
): { markers: PhenoAgeBiomarkers; missing: [] } | { markers: null; missing: PhenoAgeMarker[] } {
  const value = (key: PhenoAgeMarker) =>
    results.find((result) => result.markerKey === key && result.unit === bloodMarker(key)?.unit)
      ?.value;
  const missing = PHENOAGE_MARKERS.filter((key) => value(key) === undefined);
  if (missing.length > 0) {
    return { markers: null, missing };
  }
  const read = (key: PhenoAgeMarker) => value(key)!;
  return {
    markers: {
      albuminGL: read('albumin'),
      creatinineUmolL: (read('creatinine') * 1000) / CREATININE_G_PER_MOL, // mg/L → µmol/L
      glucoseMmolL: (read('glucose_fasting') * 1000) / GLUCOSE_G_PER_MOL, // g/L → mmol/L
      crpMgDl: read('crp') / 10, // mg/L → mg/dL
      lymphocytePct: (read('lymphocytes') / read('white_blood_cells')) * 100, // both G/L
      mcvFl: read('mcv'),
      rdwPct: read('rdw'),
      alkalinePhosphataseUL: read('alkaline_phosphatase'),
      wbcThousandPerUl: read('white_blood_cells'), // G/L = 10³/µL
    },
    missing: [],
  };
}
