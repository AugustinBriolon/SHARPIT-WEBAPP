import { z } from 'zod';
import { ATHLETE_LOCALES } from '@sharpit/shared/locale';
import { parseBirthDateInput } from '@sharpit/app/lib/profile/athlete-profile-utils';
import { DUMBBELL_KG } from '@sharpit/app/lib/equipment/parse';
import { EQUIPMENT_ITEM_IDS, STRENGTH_VENUES } from '@sharpit/app/lib/equipment/catalog';
import { MAX_DECLARED_SESSIONS, PRACTICE_SPANS } from '@sharpit/app/lib/training-background/types';
import { DISPLAY_MODES } from '@sharpit/app/lib/preferences/display-mode';
import { PRACTICED_SPORTS } from '@sharpit/app/lib/practiced-sports';
import {
  MAX_SESSIONS_PER_WEEK,
  MIN_SESSIONS_PER_WEEK,
  SPRINT_CHOICES,
  TRAINING_INTENSITIES,
  AVAILABILITY_SPORTS,
  DAY_LENGTHS,
} from '@sharpit/app/lib/training-availability/types';
import { notificationPrefsPatchSchema } from '@sharpit/server/lib/notifications/notification-prefs';
import { featurePrefsPatchSchema } from '@sharpit/server/lib/features/feature-prefs';
import { HR_ZONE_METHOD_SCOPES } from '@sharpit/server/lib/threshold/hr-zone-method';

export const ATHLETE_SEXES = ['female', 'male', 'other'] as const;

/**
 * Absent is not the same as cleared.
 *
 * `z.preprocess` runs for missing keys too — Zod hands the preprocessor
 * `undefined`. Mapping that to `null` materialised every field the caller never
 * sent, and `.partial()` could no longer drop it: a `PATCH {"ftpW":215}` parsed
 * to ftpW plus nine explicit nulls, and the upsert wrote all ten. That is how a
 * profile lost its thresholds on a one-field save.
 *
 * `undefined` therefore stays `undefined` and the key disappears; only an
 * explicit `null` or an empty string means "clear this one".
 */
function patchField<T extends z.ZodTypeAny>(coerce: (value: unknown) => unknown, schema: T) {
  return z.preprocess((value) => {
    if (value === undefined) {
      return undefined;
    }
    if (value === '' || value === undefined || value === null) {
      return null;
    }
    return coerce(value);
  }, schema);
}

const toNumber = (value: unknown) => Number(value);

const nullableInt = patchField(toNumber, z.union([z.null(), z.number().int().positive()]));

/** Garmin accepts pool lengths from 10 m to 100 m. */
const nullablePoolLengthM = patchField(
  toNumber,
  z.union([z.null(), z.number().int().min(10).max(100)]),
);

const nullablePace = patchField(toNumber, z.union([z.null(), z.number().positive()]));

const nullableBedtimeMin = patchField(
  toNumber,
  z.union([z.null(), z.number().int().min(0).max(1439)]),
);

const nullableSleepMinutes = patchField(
  toNumber,
  z.union([z.null(), z.number().int().min(240).max(720)]),
);

const nullableHeightCm = patchField(
  toNumber,
  z.union([z.null(), z.number().int().min(100).max(250)]),
);

/** Body-weight target, in kilograms — optional, one decimal is enough. */
const nullableTargetWeightKg = patchField(
  toNumber,
  z.union([z.null(), z.number().min(30).max(250)]),
);

const nullableBirthDate = patchField(
  (v) => {
    if (typeof v === 'string') {
      return parseBirthDateInput(v);
    }
    if (v instanceof Date) {
      return v;
    }
    return v;
  },
  z.union([
    z.null(),
    z
      .date()
      .refine((d) => d <= new Date() && d.getUTCFullYear() >= 1920, 'Date de naissance invalide'),
  ]),
);

export const athleteEquipmentSchema = z.object({
  version: z.literal(1),
  strengthVenue: z.enum(STRENGTH_VENUES).nullable(),
  owned: z.array(z.enum(EQUIPMENT_ITEM_IDS)),
  /** Left out by an app that does not know it: the stored one stays. Null: taken back. */
  maxDumbbellKg: z.number().min(DUMBBELL_KG.min).max(DUMBBELL_KG.max).nullish(),
});

export const athletePracticedSportsSchema = z.object({
  version: z.literal(1),
  sports: z.array(z.enum(PRACTICED_SPORTS)),
});

/** « 07:30 »: a time of the athlete's day. */
const clockTime = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/);

/** Declared rhythm — both answers are independently optional. */
export const athleteTrainingAvailabilitySchema = z.object({
  version: z.literal(1),
  targetSessionsPerWeek: z
    .number()
    .int()
    .min(MIN_SESSIONS_PER_WEEK)
    .max(MAX_SESSIONS_PER_WEEK)
    .nullable(),
  availableWeekdays: z.array(z.number().int().min(0).max(6)),
  intensity: z.enum(TRAINING_INTENSITIES).optional(),
  sprints: z.enum(SPRINT_CHOICES).optional(),
  // The structured week (ADR-152): accepted as sent, normalised before it is written
  // (`sanitizeTrainingAvailabilityForPersist` drops what it cannot read).
  earliestStart: clockTime.optional(),
  latestEnd: clockTime.optional(),
  days: z
    .record(
      z.enum(['0', '1', '2', '3', '4', '5', '6']),
      z.object({
        slots: z
          .array(z.object({ start: clockTime, end: clockTime }))
          .max(4)
          .optional(),
        length: z.enum(DAY_LENGTHS).optional(),
        sports: z.array(z.enum(AVAILABILITY_SPORTS)).optional(),
      }),
    )
    .optional(),
  minHoursBetweenSessions: z.number().int().min(1).max(12).optional(),
});

const sportBackgroundSchema = z.object({
  span: z.enum(PRACTICE_SPANS),
  sessionsPerWeek: z.number().int().min(0).max(MAX_DECLARED_SESSIONS),
  continuousMin: z.number().int().min(0).max(600),
});

/** What the athlete says they do, sport by sport (ADR-218). */
export const trainingBackgroundSchema = z.object({
  version: z.literal(1),
  sports: z
    .object({
      run: sportBackgroundSchema.optional(),
      bike: sportBackgroundSchema.optional(),
      swim: sportBackgroundSchema.optional(),
    })
    .strict(),
});

/** Partial patch — personal profile, calibration and equipment save independently. */
export const athleteProfileSchema = z
  .object({
    heightCm: nullableHeightCm,
    targetWeightKg: nullableTargetWeightKg,
    birthDate: nullableBirthDate,
    sex: z.enum(ATHLETE_SEXES).nullable(),
    ftpW: nullableInt,
    maxHr: nullableInt,
    lthr: nullableInt,
    runThresholdPaceSecPerKm: nullablePace,
    runEasyPaceSecPerKm: nullablePace,
    swimCssSecPer100m: nullablePace,
    defaultPoolLengthM: nullablePoolLengthM,
    sleepTargetMinutes: nullableSleepMinutes,
    sleepBedtimeTargetMin: nullableBedtimeMin,
    equipment: athleteEquipmentSchema.nullable(),
    practicedSports: athletePracticedSportsSchema.nullable(),
    trainingAvailability: athleteTrainingAvailabilitySchema.nullable(),
    trainingBackground: trainingBackgroundSchema.nullable(),
    displayMode: z.enum(DISPLAY_MODES),
    locale: z.enum(ATHLETE_LOCALES),
    /** Any subset; merged over what is stored. Null resets to the defaults. */
    notificationPrefs: notificationPrefsPatchSchema.nullable(),
    featurePrefs: featurePrefsPatchSchema.nullable(),
    hrZoneMethod: z.enum(['LTHR', 'MAX_HR', 'HR_RESERVE']),
    /** Where a new zone method applies (ADR-165); absent = 'history'. */
    hrZoneMethodScope: z.enum(HR_ZONE_METHOD_SCOPES),
  })
  .partial()
  .refine((data) => Object.keys(data).length > 0, {
    message: 'Aucune donnée à mettre à jour',
  });

export type AthleteProfileInput = z.infer<typeof athleteProfileSchema>;
export type AthleteEquipmentInput = z.infer<typeof athleteEquipmentSchema>;
export type AthletePracticedSportsInput = z.infer<typeof athletePracticedSportsSchema>;
