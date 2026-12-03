import { generateText } from 'ai';
import { z } from 'zod';
import { prisma } from '@sharpit/db/client';
import { hasProAccess } from '@sharpit/app/lib/access/tier';
import {
  COACH_COPY_STYLE_RULE,
  sanitizeCoachCopy,
} from '@sharpit/app/lib/coach/sanitize-coach-copy';
import { COACH_MODEL, coachAsyncGatewayOptions, isCoachConfigured } from '@sharpit/server/lib/ai';
import { recordAiUsage } from '@sharpit/server/lib/ai/usage';
import { ensureFreeAiBudget } from '@sharpit/server/lib/access/ai-budget';
import {
  buildCoachContext,
  formatCoachContext,
} from '@sharpit/server/lib/coach/context/coach-context';
import { postToCoachInbox } from '@sharpit/server/lib/coach/coach-inbox';
import { inAnswerLanguage, inAthleteLocale } from '@sharpit/server/lib/locale/locale-context';
import { sendWhenAwake } from '@sharpit/server/lib/push/quiet-hours';

/**
 * Check-ins the athlete schedules (ADR-164): « every Friday morning, tell me if my legs are fresh
 * for Saturday's long ride ». They run on the scheduled syncs (Vercel Hobby runs each cron once a
 * day): the morning one and the midday one, on the athlete's clock.
 */

export const CHECK_IN_MOMENTS = ['MORNING', 'MIDDAY'] as const;
export type CheckInMoment = (typeof CHECK_IN_MOMENTS)[number];

/** Enough to cover a week's habits without filling the coach's budget on their own. */
export const MAX_CHECK_INS = 5;

/** Minutes after midnight, athlete-local, each moment runs in: the 06:30 and 12:00 UTC syncs. */
const MOMENT_WINDOWS: Record<CheckInMoment, readonly [number, number]> = {
  MORNING: [5 * 60, 11 * 60],
  MIDDAY: [11 * 60, 17 * 60],
};

export const checkInInputSchema = z.object({
  instruction: z.string().trim().min(3).max(280),
  moment: z.enum(CHECK_IN_MOMENTS),
  weekdays: z.array(z.number().int().min(1).max(7)).max(7).default([]),
  once: z.boolean().default(false),
});

export const checkInPatchSchema = checkInInputSchema.partial().extend({
  active: z.boolean().optional(),
});

export type CheckInInput = z.infer<typeof checkInInputSchema>;

type CheckInRow = {
  id: string;
  instruction: string;
  moment: string;
  weekdays: number[];
  once: boolean;
  active: boolean;
  lastRunDay: string | null;
};

const checkInSelect = {
  id: true,
  instruction: true,
  moment: true,
  weekdays: true,
  once: true,
  active: true,
  lastRunDay: true,
} as const;

/** ISO weekday (1 Monday … 7 Sunday) of a YYYY-MM-DD day. */
export function isoWeekday(dayId: string): number {
  const day = new Date(`${dayId}T12:00:00Z`).getUTCDay();
  return day === 0 ? 7 : day;
}

/** Whether a check-in runs now: active, on one of its days, in its moment, not yet today. */
export function isCheckInDue(
  checkIn: Pick<CheckInRow, 'moment' | 'weekdays' | 'active' | 'lastRunDay'>,
  clock: { dayId: string; minute: number },
): boolean {
  const window = MOMENT_WINDOWS[checkIn.moment as CheckInMoment];
  if (!checkIn.active || !window || checkIn.lastRunDay === clock.dayId) {
    return false;
  }
  if (checkIn.weekdays.length > 0 && !checkIn.weekdays.includes(isoWeekday(clock.dayId))) {
    return false;
  }
  return clock.minute >= window[0] && clock.minute < window[1];
}

export function listCheckIns(athleteId: string) {
  return prisma.coachCheckIn.findMany({
    where: { athleteId },
    select: checkInSelect,
    orderBy: { createdAt: 'asc' },
  });
}

/** Null when the athlete already has the maximum. */
export async function createCheckIn(athleteId: string, input: CheckInInput) {
  const count = await prisma.coachCheckIn.count({ where: { athleteId } });
  if (count >= MAX_CHECK_INS) {
    return null;
  }
  return prisma.coachCheckIn.create({
    data: { athleteId, ...input, weekdays: [...new Set(input.weekdays)].sort() },
    select: checkInSelect,
  });
}

/** Null when the check-in is not the athlete's. */
export async function updateCheckIn(
  athleteId: string,
  id: string,
  patch: z.infer<typeof checkInPatchSchema>,
) {
  const owned = await prisma.coachCheckIn.findFirst({
    where: { id, athleteId },
    select: { id: true },
  });
  if (!owned) {
    return null;
  }
  const data = patch.weekdays ? { ...patch, weekdays: [...new Set(patch.weekdays)].sort() } : patch;
  return prisma.coachCheckIn.update({ where: { id }, data, select: checkInSelect });
}

export async function deleteCheckIn(athleteId: string, id: string): Promise<boolean> {
  const { count } = await prisma.coachCheckIn.deleteMany({ where: { id, athleteId } });
  return count > 0;
}

const CHECK_IN_SYSTEM = `Tu es le coach d'un athlète d'endurance. L'athlète t'a demandé de faire un point régulier avec une consigne précise. Réponds à cette consigne à partir de ses données du jour, en 2 à 4 phrases, en le tutoyant : un constat chiffré, ce que ça implique pour aujourd'hui ou les prochains jours, et une action concrète si elle s'impose. Pas de salutation, pas de titre, pas de liste. ${COACH_COPY_STYLE_RULE}`;

const PUSH_TITLE = { fr: '💬 Ton point de suivi', en: '💬 Your check-in' } as const;
const PUSH_BODY_MAX = 140;

/** The coach's answer to one check-in, from today's data. */
async function writeCheckIn(
  athleteId: string,
  instruction: string,
  dayId: string,
): Promise<string> {
  const ctx = await buildCoachContext(athleteId, new Date(`${dayId}T12:00:00`));
  const { text, usage } = await generateText({
    model: COACH_MODEL,
    system: inAnswerLanguage(CHECK_IN_SYSTEM),
    prompt: `${formatCoachContext(ctx)}\n\nConsigne de l'athlète pour ce point : ${instruction}`,
    providerOptions: coachAsyncGatewayOptions,
    telemetry: { functionId: 'coach-check-in' },
  });
  void recordAiUsage(athleteId, 'coach', { ...usage, model: COACH_MODEL });
  return sanitizeCoachCopy(text.trim());
}

function pushBody(text: string): string {
  return text.length <= PUSH_BODY_MAX ? text : `${text.slice(0, PUSH_BODY_MAX - 1).trimEnd()}…`;
}

/**
 * Runs the athlete's check-ins due now, one after another, at a scheduled sync. Pro only (the
 * coach is, ADR-097), within the coach budget, never twice a day. Never throws: a sync must not
 * fail on a check-in.
 */
export async function runDueCoachCheckIns(
  athleteId: string,
  clock: { dayId: string; minute: number },
): Promise<number> {
  try {
    if (!isCoachConfigured()) {
      return 0;
    }
    const [profile, checkIns] = await Promise.all([
      prisma.athleteProfile.findUnique({
        where: { id: athleteId },
        select: { tier: true, locale: true },
      }),
      prisma.coachCheckIn.findMany({ where: { athleteId, active: true }, select: checkInSelect }),
    ]);
    const due = checkIns.filter((checkIn) => isCheckInDue(checkIn, clock));
    if (due.length === 0 || !hasProAccess(profile?.tier ?? 'FREE')) {
      return 0;
    }
    let ran = 0;
    for (const checkIn of due) {
      if (!(await ensureFreeAiBudget(athleteId)).allowed) {
        break;
      }
      // Claimed before the model call: a sync that overlaps another never writes it twice.
      const { count } = await prisma.coachCheckIn.updateMany({
        where: { id: checkIn.id, OR: [{ lastRunDay: null }, { lastRunDay: { not: clock.dayId } }] },
        data: { lastRunDay: clock.dayId, ...(checkIn.once ? { active: false } : {}) },
      });
      if (count === 0) {
        continue;
      }
      const text = await inAthleteLocale(athleteId, () =>
        writeCheckIn(athleteId, checkIn.instruction, clock.dayId),
      );
      if (!text) {
        continue;
      }
      await postToCoachInbox(athleteId, {
        kind: 'checkin',
        key: `checkin:${checkIn.id}:${clock.dayId}`,
        text,
        action: null,
      });
      const locale = profile?.locale === 'en' ? 'en' : 'fr';
      await sendWhenAwake(athleteId, {
        aps: {
          alert: { title: PUSH_TITLE[locale], body: pushBody(text) },
          sound: 'default',
          'thread-id': 'coach-check-in',
        },
        url: '/coach',
      });
      ran += 1;
    }
    return ran;
  } catch (error) {
    console.error('[coach-check-ins] run', { athleteId, hasError: Boolean(error) });
    return 0;
  }
}
