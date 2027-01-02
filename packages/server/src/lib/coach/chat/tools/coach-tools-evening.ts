import { tool } from 'ai';
import { z } from 'zod';
import type { V1Evening } from '@sharpit/app/lib/evening-stretch/evenings-v1';
import { EVENING_FOCUSES } from '@sharpit/app/lib/evening-stretch/routine';
import {
  EVENING_EARLIEST_MIN,
  EVENING_LATEST_MIN,
  EVENING_MINUTES,
} from '@sharpit/app/lib/evening-stretch/settings';
import { minuteOfClock } from '@sharpit/server/lib/athlete-time-zone';
import { changeEvening, eveningOn } from '@sharpit/server/lib/evening-stretch/service';

export type EveningStretchOutput =
  | { ok: true; removed: true; date: string }
  | { ok: true; evening: V1Evening }
  | { ok: false; error: string };

const closestMinutes = (asked: number) =>
  EVENING_MINUTES.reduce((best, one) =>
    Math.abs(one - asked) < Math.abs(best - asked) ? one : best,
  );

/**
 * Puts, moves or takes away one evening of stretches (ADR-268). Done at once, without a card to
 * accept: it is beside the plan, weighs nothing, and the same words undo it.
 */
export function buildEveningCoachTools(athleteId: string) {
  return {
    setEveningStretch: tool({
      description:
        "Programme, modifie ou retire les étirements d'UN soir (séance courte et calme, hors plan, sans charge). Seulement si l'athlète le demande. N'utilise jamais createPlannedSession pour des étirements du soir. Après l'outil, dis en une ou deux phrases ce qui est prévu : la carte montre le reste.",
      inputSchema: z.object({
        action: z.enum(['set', 'remove']),
        date: z
          .string()
          .regex(/^\d{4}-\d{2}-\d{2}$/)
          .describe('Le soir voulu, yyyy-MM-dd. « Ce soir » = aujourd’hui.'),
        focus: z
          .enum(EVENING_FOCUSES)
          .optional()
          .describe('legs jambes, hips hanches, back dos, shoulders épaules, whole tout le corps.'),
        minutes: z.number().int().min(5).max(30).optional(),
        time: z
          .string()
          .regex(/^\d{1,2}:\d{2}$/)
          .optional()
          .describe('HH:mm, entre 19:00 et 23:00. Omettre pour garder son heure habituelle.'),
      }),
      execute: async ({ action, date, focus, minutes, time }): Promise<EveningStretchOutput> => {
        try {
          if (action === 'remove') {
            await changeEvening(athleteId, date, { status: 'REMOVED' });
            return { ok: true, removed: true, date };
          }
          const start = minuteOfClock(time);
          const week = await changeEvening(athleteId, date, {
            status: 'PLANNED',
            ...(focus ? { focus } : {}),
            ...(minutes ? { minutes: closestMinutes(minutes) } : {}),
            ...(start === null
              ? {}
              : { startMin: Math.min(EVENING_LATEST_MIN, Math.max(EVENING_EARLIEST_MIN, start)) }),
          });
          const evening = eveningOn(week, date);
          return evening
            ? { ok: true, evening }
            : { ok: false, error: 'Ce soir est déjà passé : propose un autre jour.' };
        } catch (error) {
          console.error('[coach/setEveningStretch]', { ok: false, hasError: Boolean(error) });
          return { ok: false, error: 'Impossible de programmer ces étirements.' };
        }
      },
    }),
  };
}
