import type { EquipmentItemId, StrengthVenue } from '@sharpit/app/lib/equipment/catalog';

/** Persisted athlete equipment inventory (AthleteProfile.equipment). */
export type AthleteEquipment = {
  version: 1;
  strengthVenue: StrengthVenue | null;
  owned: EquipmentItemId[];
  /** The heaviest dumbbell owned, one alone. Absent: never said. */
  maxDumbbellKg?: number;
};

export const EMPTY_ATHLETE_EQUIPMENT: AthleteEquipment = {
  version: 1,
  strengthVenue: null,
  owned: [],
};
