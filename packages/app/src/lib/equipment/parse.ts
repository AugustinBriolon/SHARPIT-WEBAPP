import {
  EQUIPMENT_CATALOG,
  isEquipmentItemId,
  isStrengthVenue,
  type EquipmentItemId,
  type StrengthVenue,
} from '@sharpit/app/lib/equipment/catalog';
import { EMPTY_ATHLETE_EQUIPMENT, type AthleteEquipment } from '@sharpit/app/lib/equipment/types';
import { isSet } from '@sharpit/shared/value';

function uniqueOwned(ids: EquipmentItemId[]): EquipmentItemId[] {
  return [...new Set(ids)];
}

/** Drop home-only strength items when venue no longer allows them. */
export function sanitizeOwnedForVenue(
  owned: EquipmentItemId[],
  strengthVenue: StrengthVenue | null,
): EquipmentItemId[] {
  return uniqueOwned(owned).filter((id) => {
    const item = EQUIPMENT_CATALOG.find((entry) => entry.id === id);
    if (!item?.requiresStrengthVenue) {
      return true;
    }
    if (strengthVenue === undefined || strengthVenue === null) {
      return false;
    }
    return item.requiresStrengthVenue.includes(strengthVenue as 'home' | 'both');
  });
}

export const DUMBBELL_KG = { min: 1, max: 100 };

function isDumbbellKg(value: unknown): value is number {
  return typeof value === 'number' && value >= DUMBBELL_KG.min && value <= DUMBBELL_KG.max;
}

export function normalizeAthleteEquipment(raw: unknown): AthleteEquipment {
  if (raw === undefined || raw === null || typeof raw !== 'object' || Array.isArray(raw)) {
    return { ...EMPTY_ATHLETE_EQUIPMENT };
  }

  const record = raw as Record<string, unknown>;
  const strengthVenue =
    typeof record.strengthVenue === 'string' && isStrengthVenue(record.strengthVenue)
      ? record.strengthVenue
      : null;

  const ownedRaw = Array.isArray(record.owned) ? record.owned : [];
  const owned = ownedRaw.filter(
    (id): id is EquipmentItemId => typeof id === 'string' && isEquipmentItemId(id),
  );

  const kept = sanitizeOwnedForVenue(owned, strengthVenue);
  return {
    version: 1,
    strengthVenue,
    owned: kept,
    ...(kept.includes('strength_dumbbells') && isDumbbellKg(record.maxDumbbellKg)
      ? { maxDumbbellKg: record.maxDumbbellKg }
      : {}),
  };
}

export function hasConfiguredEquipment(equipment: AthleteEquipment): boolean {
  return isSet(equipment.strengthVenue) || equipment.owned.length > 0;
}

export function toggleOwnedItem(
  equipment: AthleteEquipment,
  itemId: EquipmentItemId,
  enabled: boolean,
): AthleteEquipment {
  const without = equipment.owned.filter((id) => id !== itemId);
  const owned = enabled ? [...without, itemId] : without;
  return {
    ...equipment,
    owned: sanitizeOwnedForVenue(owned, equipment.strengthVenue),
  };
}

export function setStrengthVenue(
  equipment: AthleteEquipment,
  strengthVenue: StrengthVenue | null,
): AthleteEquipment {
  return {
    ...equipment,
    strengthVenue,
    owned: sanitizeOwnedForVenue(equipment.owned, strengthVenue),
  };
}
