/**
 * What the athlete asked of their evening stretches (ADR-268): how many, when, how long, and who
 * picks the evenings. Pure.
 */
import { z } from 'zod';

export const EVENING_MINUTES = [8, 12, 15, 20] as const;
export const EVENING_MOST_PER_WEEK = 4;
/** Seven in the evening to eleven: before it is an afternoon, after it is the night. */
export const EVENING_EARLIEST_MIN = 19 * 60;
export const EVENING_LATEST_MIN = 23 * 60;

const dayId = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);

const minutesSchema = z.union([z.literal(8), z.literal(12), z.literal(15), z.literal(20)]);

const settingsFields = {
  perWeek: z.number().int().min(0).max(EVENING_MOST_PER_WEEK),
  minutes: minutesSchema,
  /** Minutes after midnight; null follows the athlete's usual bedtime. */
  startMin: z.number().int().min(EVENING_EARLIEST_MIN).max(EVENING_LATEST_MIN).nullable(),
  /** AUTO: SharpIt fills the week up to `perWeek`. MANUAL: only the evenings chosen. */
  mode: z.enum(['AUTO', 'MANUAL']),
  /** The evenings kept every week, in both modes; 0 is Sunday. */
  weekdays: z.array(z.number().int().min(0).max(6)).max(7),
  reminds: z.boolean(),
};

export const eveningSettingsSchema = z.object({
  ...settingsFields,
  /** The day it began: what came before is not read as evenings left aside. */
  since: dayId,
  /** The last time fewer evenings were offered, so that a « non » is heard. */
  fewerAskedOn: dayId.nullable(),
});

export const eveningSettingsPatchSchema = z
  .object({ ...settingsFields, keepsCount: z.literal(true) })
  .partial()
  .strict();

export type EveningSettings = z.infer<typeof eveningSettingsSchema>;
export type EveningSettingsPatch = z.infer<typeof eveningSettingsPatchSchema>;

/** Two evenings of twelve minutes: about what range gains ask for in a week (ADR-268). */
export function defaultEveningSettings(since: string, perWeek: number): EveningSettings {
  return {
    perWeek,
    minutes: 12,
    startMin: null,
    mode: 'AUTO',
    weekdays: [],
    reminds: true,
    since,
    fewerAskedOn: null,
  };
}

/** Stored settings, or null when there are none that can be read. */
export function readEveningSettings(stored: unknown): EveningSettings | null {
  const parsed = eveningSettingsSchema.safeParse(stored);
  return parsed.success ? parsed.data : null;
}

/** Whether evenings are on at all: strength then leaves the stretches to them. */
export function hasEvenings(settings: EveningSettings | null, sports: readonly string[]): boolean {
  if (!settings) {
    return sports.includes('stretching');
  }
  return settings.mode === 'MANUAL' ? settings.weekdays.length > 0 : settings.perWeek > 0;
}

const DEFAULT_START_MIN = 21 * 60 + 30;
const BEFORE_BED_MIN = 75;
const DAY_MIN = 24 * 60;

/** An hour and a quarter before the usual bedtime, on a quarter; half past nine without one. */
export function startBeforeBed(bedtimeMin: number | null): number {
  if (bedtimeMin === null) {
    return DEFAULT_START_MIN;
  }
  // Past midnight is still that evening's night.
  const bed = bedtimeMin < DAY_MIN / 2 ? bedtimeMin + DAY_MIN : bedtimeMin;
  const start = Math.round((bed - BEFORE_BED_MIN) / 15) * 15;
  return Math.min(EVENING_LATEST_MIN - 30, Math.max(EVENING_EARLIEST_MIN, start));
}
