import { isSet } from '@sharpit/shared/value';
import type { SessionAnalysis } from '@sharpit/app/lib/validators/coach';
import {
  clampScore,
  DURATION_VERDICT_RATIO,
  ratioReading,
  type Reading,
} from '@sharpit/server/lib/planned-session/computed-compliance';
import {
  fmtPace,
  ON_TARGET_TOLERANCE_SEC_PER_KM,
  runPaceGap,
  type RunWorkSummary,
} from '@sharpit/server/lib/coach/plan/run-work-blocks';

/**
 * The stream settles a run's intensity; the model only reads it (ADR-183).
 *
 * When the detected work held the plan's band, an intensity verdict (easier, harder) is the model
 * reading the whole-session average despite the prompt: it gives way to what the figures say —
 * shorter, longer or as planned — and the score cannot fall below the computed one.
 */

type Durations = { plannedDurationMin: number | null; actualDurationSec: number | null };

function durationReading({ plannedDurationMin, actualDurationSec }: Durations): Reading | null {
  return plannedDurationMin && actualDurationSec
    ? ratioReading(actualDurationSec, plannedDurationMin * 60)
    : null;
}

function workReading(work: RunWorkSummary): Reading | null {
  return work.target.plannedWorkSec ? ratioReading(work.workSec, work.target.plannedWorkSec) : null;
}

type VolumeVerdict = 'AS_PLANNED' | 'SHORTER' | 'LONGER';

/** Shorter when the work or the session fell short; the work's shortfall speaks first. */
function volumeVerdict(readings: Reading[]): VolumeVerdict {
  const off = readings.find((r) => Math.abs(r.gap) > DURATION_VERDICT_RATIO * 100);
  if (!off) {
    return 'AS_PLANNED';
  }
  return off.gap < 0 ? 'SHORTER' : 'LONGER';
}

const SUMMARY: Record<VolumeVerdict, string> = {
  AS_PLANNED: 'Allure cible tenue sur le travail prévu.',
  SHORTER: 'Allure cible tenue, sur un travail plus court que prévu.',
  LONGER: 'Allure cible tenue, sur un travail plus long que prévu.',
};

function workRemark(work: RunWorkSummary): string {
  const { band } = work.target;
  return `Travail : ${Math.round(work.workSec / 60)} min à ${fmtPace(work.workPaceSecPerKm!)}, pour une cible de ${fmtPace(band.fastSecPerKm)} à ${fmtPace(band.slowSecPerKm)} (échauffement exclu).`;
}

export function applyRunPaceGuard(
  analysis: SessionAnalysis,
  work: RunWorkSummary | null,
  durations: Durations,
): SessionAnalysis {
  const gap = work ? runPaceGap(work) : null;
  if (!work || !isSet(gap) || Math.abs(gap) > ON_TARGET_TOLERANCE_SEC_PER_KM) {
    return analysis;
  }
  const volume = [workReading(work), durationReading(durations)].filter(
    (r): r is Reading => r !== null,
  );
  const computed = clampScore(
    [...volume.map((r) => r.score), 100].reduce((sum, s) => sum + s, 0) / (volume.length + 1),
  );
  const complianceScore = Math.max(analysis.complianceScore, computed);
  if (analysis.verdict !== 'EASIER' && analysis.verdict !== 'HARDER') {
    return { ...analysis, complianceScore };
  }
  const verdict = volumeVerdict(volume);
  return {
    ...analysis,
    complianceScore,
    verdict,
    summary: SUMMARY[verdict],
    remarks: [workRemark(work), ...analysis.remarks],
  };
}
