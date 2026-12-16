/**
 * OBSERVATION ENGINE — Normalization
 *
 * Pure functions. No I/O. No side effects. No framework dependencies.
 *
 * Responsibilities:
 *   1. Assign a training-day ID (handles the athlete-configurable day boundary)
 *   2. Classify quality (based on measurement method + source)
 *   3. Produce the final Observation by merging raw data with ObservationMeta
 *
 * This function MUST NOT perform domain reasoning:
 *   - No TSS computation
 *   - No baseline comparison
 *   - No signal extraction
 *   - No interpretation of any value
 */

import { computeTrainingDayId } from '../training/training-day';
import type {
  RawObservation,
  Observation,
  ObservationMeta,
  ObservationQuality,
  QualityFlag,
  AthleteObservationConfig,
} from './types';

/** Default: local midnight. Configurable per athlete (e.g. 4 for pre-dawn cutoff). */
const DEFAULT_TRAINING_DAY_START_HOUR = 0;
const DEFAULT_TIMEZONE = 'Europe/Paris';

// ─────────────────────────────────────────────────────────────────────────────
// Training-day assignment
// ─────────────────────────────────────────────────────────────────────────────

/**
 * Returns the timestamp to use for training-day assignment.
 *
 * For SLEEP: the wake time determines which training day the sleep belongs to.
 *   (A sleep on the night of 2026-07-01/02 that ends at 07:00 on 2026-07-02
 *    belongs to training day 2026-07-02, the day the athlete is preparing for.)
 *
 * For all other types: use the observation timestamp directly.
 */
function getTrainingDayAnchor(raw: RawObservation): Date {
  if (raw.type === 'SLEEP') {
    return raw.wakeTimestamp;
  }
  return raw.timestamp;
}

// ─────────────────────────────────────────────────────────────────────────────
// Quality classification
// ─────────────────────────────────────────────────────────────────────────────

function deriveSessionQuality(
  raw: Extract<RawObservation, { type: 'SESSION' }>,
): ObservationQuality {
  if (raw.powerData?.quality === 'MEASURED_DIRECT') {
    return 'MEASURED_DIRECT';
  }
  if (raw.hrData?.quality === 'MEASURED_DIRECT') {
    return 'MEASURED_DIRECT';
  }
  if (raw.hrData?.quality === 'MEASURED_OPTICAL') {
    return 'MEASURED_OPTICAL';
  }
  return 'ESTIMATED';
}

const QUALITY_BY_TYPE: {
  [K in RawObservation['type']]: (raw: Extract<RawObservation, { type: K }>) => ObservationQuality;
} = {
  SESSION: deriveSessionQuality,
  HRV: (raw) => (raw.measurementMethod === 'CHEST_STRAP' ? 'MEASURED_DIRECT' : 'MEASURED_OPTICAL'),
  SLEEP: () => 'MEASURED_OPTICAL',
  RESTING_HR: () => 'MEASURED_OPTICAL',
  SUBJECTIVE: () => 'MANUAL',
  PHYSICAL_CONDITION: () => 'MANUAL',
  BODY_COMPOSITION: (raw) => (raw.source === 'MANUAL' ? 'MANUAL' : 'MEASURED_DIRECT'),
  GARMIN_READINESS: () => 'PROPRIETARY_MODEL',
  GARMIN_BATTERY: () => 'PROPRIETARY_MODEL',
  NUTRITION: () => 'MANUAL',
};

function deriveQuality(raw: RawObservation): ObservationQuality {
  return QUALITY_BY_TYPE[raw.type](raw as never);
}

// ─────────────────────────────────────────────────────────────────────────────
// Public surface
// ─────────────────────────────────────────────────────────────────────────────

/**
 * Builds a normalized Observation from a validated raw observation.
 *
 * Called exclusively by the engine after a successful validate() call.
 * The `id` has already been assigned by the engine before this call.
 */
type NormalizeInput = {
  id: string;
  athleteId: string;
  raw: RawObservation;
  validationFlags: QualityFlag[];
  config?: AthleteObservationConfig;
};

export function normalize(input: NormalizeInput): Observation {
  const { id, athleteId, raw, validationFlags, config } = input;
  const trainingDayStartHour = config?.trainingDayStartHour ?? DEFAULT_TRAINING_DAY_START_HOUR;
  const timezone = config?.timezone ?? DEFAULT_TIMEZONE;

  const anchor = getTrainingDayAnchor(raw);
  const trainingDayId = computeTrainingDayId(anchor, { trainingDayStartHour, timezone });
  const quality = deriveQuality(raw);

  const meta: ObservationMeta = {
    id,
    athleteId,
    quality,
    qualityFlags: Object.freeze(validationFlags),
    trainingDayId,
    normalizedAt: new Date(),
  };

  return { ...raw, ...meta } as Observation;
}
