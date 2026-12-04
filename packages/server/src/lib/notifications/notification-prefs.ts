import { z } from 'zod';

/**
 * Which pushes the athlete wants (Paramètres → Notifications). Stored versioned on
 * `AthleteProfile.notificationPrefs`; null or anything unreadable means the defaults.
 *
 * `morningVerdict` goes out as soon as the night reaches the server (a sync, an Apple Health
 * upload), never before `morningTime` on the athlete's clock (5 a.m. when unset), with a 09:30
 * UTC fallback; `sessionDone` once a synced activity counts for a planned session;
 * `missedSession` the day after a session nothing counted for.
 */
export type NotificationPrefs = {
  version: 1;
  morningVerdict: boolean;
  /** "HH:mm", athlete-local: the verdict waits for it. Null = as soon as the night is read. */
  morningTime: string | null;
  weeklyReview: boolean;
  sessionReminder: boolean;
  /** « Séance dans la boîte » after a synced activity is linked to the plan. */
  sessionDone: boolean;
  /** « Dommage pour hier » the day after a planned session nothing counted for. */
  missedSession: boolean;
  syncAlerts: boolean;
  /** « Cible du jour atteinte » when today’s strain enters the target band (ADR-079). */
  targetStrain: boolean;
  /** « Seuil à mettre à jour » when a sync brings a new threshold proposal (ADR-176). */
  thresholdProposal: boolean;
  /**
   * The one switch the journal reminders had before 2026-12-03. Kept so an iPhone build that
   * still reads or writes it is not refused; `hydrationReminder` takes its value until set.
   */
  dayCheckIns: boolean;
  /** The on-device 10:00 reminder while no water is logged that day. */
  hydrationReminder: boolean;
  /**
   * The on-device 16:00 reminder to log the last coffee's time. Off unless asked for: an
   * athlete who rarely drinks coffee heard it every day (logged 6 days out of 27).
   */
  caffeineReminder: boolean;
  /**
   * The evening reminder to start winding down, scheduled on-device from `/api/v1/sleep`'s
   * `tonight`, only on a night before a planned session.
   */
  windDown: boolean;
};

export const DEFAULT_NOTIFICATION_PREFS: NotificationPrefs = {
  version: 1,
  morningVerdict: true,
  morningTime: null,
  weeklyReview: true,
  sessionReminder: true,
  sessionDone: true,
  missedSession: true,
  syncAlerts: true,
  targetStrain: true,
  thresholdProposal: true,
  dayCheckIns: true,
  hydrationReminder: true,
  caffeineReminder: false,
  windDown: true,
};

const morningTime = z
  .string()
  .regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'morningTime doit être au format HH:mm')
  .nullable();

/** PATCH body: any subset of the fields; the server merges and stores a full v1. */
export const notificationPrefsPatchSchema = z
  .object({
    version: z.literal(1),
    morningVerdict: z.boolean(),
    morningTime,
    weeklyReview: z.boolean(),
    sessionReminder: z.boolean(),
    sessionDone: z.boolean(),
    missedSession: z.boolean(),
    syncAlerts: z.boolean(),
    targetStrain: z.boolean(),
    thresholdProposal: z.boolean(),
    dayCheckIns: z.boolean(),
    hydrationReminder: z.boolean(),
    caffeineReminder: z.boolean(),
    windDown: z.boolean(),
  })
  .partial()
  .strict();

export type NotificationPrefsPatch = z.infer<typeof notificationPrefsPatchSchema>;

const storedSchema = notificationPrefsPatchSchema.extend({ version: z.literal(1) });

/** Stored value → full prefs; a missing field takes its default. */
export function resolveNotificationPrefs(stored: unknown): NotificationPrefs {
  const parsed = storedSchema.safeParse(stored);
  if (!parsed.success) {
    return DEFAULT_NOTIFICATION_PREFS;
  }
  return {
    ...DEFAULT_NOTIFICATION_PREFS,
    ...parsed.data,
    // An athlete who had switched the journal reminders off keeps the water one off.
    hydrationReminder:
      parsed.data.hydrationReminder ??
      parsed.data.dayCheckIns ??
      DEFAULT_NOTIFICATION_PREFS.hydrationReminder,
    version: 1,
  };
}

/** Applies a PATCH to what is stored; null resets to the defaults. */
export function mergeNotificationPrefs(
  stored: unknown,
  patch: NotificationPrefsPatch | null,
): NotificationPrefs {
  if (patch === null) {
    return DEFAULT_NOTIFICATION_PREFS;
  }
  return { ...resolveNotificationPrefs(stored), ...patch, version: 1 };
}

export function wantsMorningVerdict(stored: unknown): boolean {
  return resolveNotificationPrefs(stored).morningVerdict;
}
