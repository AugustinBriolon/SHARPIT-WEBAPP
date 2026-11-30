import type { HrZoneMethod } from '@prisma/client';
import { prisma } from '@sharpit/db/client';
import { addTrainingDays } from '@sharpit/core/training/training-day';
import {
  hrZoneMethodForDay,
  type HrZoneMethodSetting,
} from '@sharpit/app/lib/activity/detail/activity-analysis';

/** « Tout l'historique ou à partir d'aujourd'hui ? » — asked when the zone method changes. */
export const HR_ZONE_METHOD_SCOPES = ['history', 'fromToday'] as const;
export type HrZoneMethodScope = (typeof HR_ZONE_METHOD_SCOPES)[number];

export interface HrZoneMethodChange {
  /** The profile columns to write. */
  patch: HrZoneMethodSetting;
  /** Session features to recompute from this training day on; null = the whole history. */
  invalidateFrom: string | null;
}

/**
 * What a method choice writes (ADR-165), or null when nothing changes. 'history' rewrites every
 * day; 'fromToday' keeps the method in effect yesterday for the days before today — only the
 * last switch is remembered.
 */
export function hrZoneMethodChange(
  current: HrZoneMethodSetting,
  next: HrZoneMethod,
  scope: HrZoneMethodScope,
  todayId: string,
): HrZoneMethodChange | null {
  if (scope === 'history') {
    const unchanged = next === current.hrZoneMethod && current.hrZoneMethodSince === null;
    return unchanged
      ? null
      : {
          patch: { hrZoneMethod: next, hrZoneMethodSince: null, hrZoneMethodBefore: null },
          invalidateFrom: null,
        };
  }
  if (next === current.hrZoneMethod) {
    return null;
  }
  return {
    patch: {
      hrZoneMethod: next,
      hrZoneMethodSince: todayId,
      hrZoneMethodBefore: hrZoneMethodForDay(current, addTrainingDays(todayId, -1)),
    },
    invalidateFrom: todayId,
  };
}

/** Session features hold `timeInZones`: marked stale, the feature engine recomputes them lazily. */
export async function invalidateSessionZones(
  athleteId: string,
  fromTrainingDayId: string | null,
): Promise<void> {
  await prisma.featureSet.updateMany({
    where: {
      athleteId,
      category: 'SESSION',
      status: 'COMPUTED',
      ...(fromTrainingDayId ? { trainingDayId: { gte: fromTrainingDayId } } : {}),
    },
    data: { status: 'INVALIDATED' },
  });
}
