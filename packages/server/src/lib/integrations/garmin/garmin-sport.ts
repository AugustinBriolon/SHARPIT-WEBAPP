import type { IActivity } from '@flow-js/garmin-connect/dist/garmin/types/activity';

/**
 * The sport as the watch named it, for display only (ADR-224): `Activity.type` stays the coarse
 * family that load, records and the plan read. Garmin repeats some sports with a suffix
 * (`TENNIS_V2`, `SNOWBOARDING_WS`) and spells padel its own way.
 */
export function garminSportKey(typeKey: string | null | undefined): string | null {
  const key = (typeKey ?? '')
    .trim()
    .toLowerCase()
    .replace(/_(v\d+|ws)$/, '');
  if (!key || key === 'other' || key === 'unknown') {
    return null;
  }
  return key === 'paddelball' ? 'padel' : key;
}

/** What the watch measured, whatever the sport: the per-sport tables only know four of them. */
export type ActivityMeasures = {
  distanceM?: number;
  avgHr?: number;
  maxHr?: number;
  maxSpeedMps?: number;
  calories?: number;
  elevationM?: number;
  elevationLossM?: number;
  steps?: number;
  /** The watch as Garmin names it, shown beside its figures (Garmin's API Brand Guidelines). */
  device?: string;
};

function positive(value: unknown): number | undefined {
  return typeof value === 'number' && Number.isFinite(value) && value > 0 ? value : undefined;
}

function whole(value: unknown): number | undefined {
  const known = positive(value);
  return known === undefined ? undefined : Math.round(known);
}

/** Garmin says « unknown » for a watch it cannot name. */
function deviceName(value: unknown): string | undefined {
  const name = typeof value === 'string' ? value.trim() : '';
  return name && name.toLowerCase() !== 'unknown' ? name : undefined;
}

/** Undefined when the watch gave none, so that a later push without them erases nothing. */
export function garminMeasures(activity: IActivity): ActivityMeasures | undefined {
  const raw = activity as unknown as Record<string, unknown>;
  const measures: ActivityMeasures = {
    distanceM: positive(raw.distance),
    avgHr: whole(raw.averageHR),
    maxHr: whole(raw.maxHR),
    maxSpeedMps: positive(raw.maxSpeed),
    calories: whole(raw.calories),
    elevationM: positive(raw.elevationGain),
    elevationLossM: positive(raw.elevationLoss),
    steps: whole(raw.steps),
    device: deviceName(raw.deviceName),
  };
  const known = Object.entries(measures).filter(([, value]) => value !== undefined);
  return known.length > 0 ? (Object.fromEntries(known) as ActivityMeasures) : undefined;
}
