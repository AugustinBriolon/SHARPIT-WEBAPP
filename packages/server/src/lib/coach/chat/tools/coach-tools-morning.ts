import { tool } from 'ai';
import { z } from 'zod';
import { todayIsoDate } from '@sharpit/app/lib/health/activity-status';
import { getMorningRecalibrationPresentation } from '@sharpit/server/lib/morning-recalibration/service';

export type MorningLengthOutput = { ok: true; durationMin: number } | { ok: false; error: string };

/** The offered length closest to the one asked for; the plan's own counts as one. */
function closest(minutes: number, lengths: readonly number[]): number {
  return lengths.reduce((best, length) =>
    Math.abs(length - minutes) < Math.abs(best - minutes) ? length : best,
  );
}

/**
 * Moves the morning's proposal to another length while it is talked over (ADR-249). It writes
 * nothing: the app sets its card on that length, and the athlete accepts it there or not.
 */
export function buildMorningCoachTools(athleteId: string) {
  return {
    setMorningLength: tool({
      description:
        "Règle la carte de la proposition du matin sur une autre durée. N'enregistre RIEN : l'athlète valide sur la carte. À appeler en dernier, après ta phrase, avec une des durées possibles.",
      inputSchema: z.object({ durationMin: z.number().int().min(5).max(600) }),
      execute: async ({ durationMin }): Promise<MorningLengthOutput> => {
        const proposal = await getMorningRecalibrationPresentation(athleteId, todayIsoDate());
        const lengths = (proposal?.lengths ?? []).map((length) => length.durationMin);
        if (!proposal || lengths.length === 0) {
          return { ok: false, error: 'Aucune durée à régler aujourd’hui.' };
        }
        const planned = proposal.fromDurationMin;
        return {
          ok: true,
          durationMin: closest(durationMin, planned ? [...lengths, planned] : lengths),
        };
      },
    }),
  };
}
