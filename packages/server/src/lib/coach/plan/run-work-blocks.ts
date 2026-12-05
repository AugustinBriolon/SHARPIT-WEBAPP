import { isSet } from '@sharpit/shared/value';
import type { EndurancePrescription } from '@sharpit/app/lib/planned-session/endurance/endurance-prescription';
import {
  resolveEnduranceTarget,
  type AthleteThresholds,
} from '@sharpit/app/lib/planned-session/endurance/endurance-targets';

/**
 * Where the work of a quality run sits in its distance stream, and at what pace.
 *
 * A tempo run's average pace counts the warm-up and the cool-down: 15 min easy before 35 min
 * at 5:28/km averages 5:55/km, slower than a 5:20–5:38 target the athlete held. This finds the
 * work from the stream and measures it against the band the plan's own steps resolve to — the
 * band the watch showed (ADR-183).
 */

export type RunPaceBand = { fastSecPerKm: number; slowSecPerKm: number };

export type RunWorkTarget = {
  band: RunPaceBand;
  /** Sum of the timed work steps; null when one is open-ended or set by distance. */
  plannedWorkSec: number | null;
  /** True when the plan alternates work with recoveries: blocks must not merge across them. */
  intervals: boolean;
};

export type RunWorkBlock = {
  startSec: number;
  endSec: number;
  paceSecPerKm: number;
};

export type RunWorkSummary = {
  target: RunWorkTarget;
  blocks: RunWorkBlock[];
  workSec: number;
  workPaceSecPerKm: number | null;
  /** Work seconds whose rolling pace sat inside, slower than, or faster than the band. */
  inBandSec: number;
  slowerSec: number;
  fasterSec: number;
  /** Before the first block: the warm-up, however long the athlete took. */
  leadInSec: number;
  leadInPaceSecPerKm: number | null;
};

/** Pace is read over a minute: GPS noise swamps anything shorter. */
const ROLLING_WINDOW_SEC = 60;
/** A minute still counts as work up to this much slower than the band (a hill, a crossing). */
const WORK_TOLERANCE_SEC_PER_KM = 20;
/** Slower stretches shorter than this stay inside a continuous block. */
const CONTINUOUS_MERGE_GAP_SEC = 180;
/** Between intervals the plan prescribes recoveries: only bridge a GPS blip. */
const INTERVAL_MERGE_GAP_SEC = 30;
const MIN_BLOCK_SEC = 120;
/** Work pace this close to the band reads as on target: watch and stream smooth differently. */
export const ON_TARGET_TOLERANCE_SEC_PER_KM = 5;

/** The band of the plan's work steps, resolved like the watch resolves it. Null without one. */
export function runWorkTarget(
  prescription: EndurancePrescription,
  thresholds: AthleteThresholds,
): RunWorkTarget | null {
  if (prescription.sport !== 'RUN') {
    return null;
  }
  const steps = prescription.blocks.flatMap((block) =>
    block.kind === 'step'
      ? [{ step: block.step, repeat: 1 }]
      : block.steps.map((step) => ({ step, repeat: block.iterations })),
  );
  const work = steps.filter(({ step }) => step.kind === 'interval');
  const bands = work.flatMap(({ step }) => {
    const { resolved } = resolveEnduranceTarget(step.target, thresholds, 'RUN');
    return resolved.metric === 'pace' ? [resolved] : [];
  });
  if (bands.length === 0) {
    return null;
  }
  const timed = work.every(({ step }) => step.duration.type === 'time');
  return {
    band: {
      fastSecPerKm: Math.min(...bands.map((b) => b.paceSecFast)),
      slowSecPerKm: Math.max(...bands.map((b) => b.paceSecSlow)),
    },
    plannedWorkSec: timed
      ? work.reduce(
          (sum, { step, repeat }) =>
            sum + (step.duration.type === 'time' ? step.duration.seconds * repeat : 0),
          0,
        )
      : null,
    intervals: prescription.blocks.some(isGuidedRepeat),
  };
}

/**
 * Repeats of guided work: what makes a session intervals. Strides added to a warm-up are a
 * repeat too, but of unguided steps — counting them split a continuous tempo at its first dip.
 */
function isGuidedRepeat(block: EndurancePrescription['blocks'][number]): boolean {
  return (
    block.kind === 'repeat' &&
    block.iterations > 1 &&
    block.steps.some((step) => step.kind === 'interval' && step.target.metric !== 'none')
  );
}

/** Seconds per km over the minute ending at each sample; null until a minute has run. */
function rollingPace(time: number[], distance: number[]): Array<number | null> {
  const pace: Array<number | null> = [];
  let start = 0;
  for (let i = 0; i < time.length; i++) {
    while (start < i && time[i]! - time[start + 1]! >= ROLLING_WINDOW_SEC) {
      start++;
    }
    const seconds = time[i]! - time[start]!;
    const meters = distance[i]! - distance[start]!;
    pace.push(seconds >= ROLLING_WINDOW_SEC && meters > 0 ? (seconds / meters) * 1000 : null);
  }
  return pace;
}

function workSpans(
  isWork: boolean[],
  time: number[],
  mergeGapSec: number,
): Array<{ start: number; end: number }> {
  const spans: Array<{ start: number; end: number }> = [];
  for (let i = 0; i < isWork.length; i++) {
    if (!isWork[i]) {
      continue;
    }
    const last = spans[spans.length - 1];
    if (last && time[i]! - time[last.end]! <= mergeGapSec) {
      last.end = i;
    } else {
      spans.push({ start: i, end: i });
    }
  }
  return spans.filter((span) => time[span.end]! - time[span.start]! >= MIN_BLOCK_SEC);
}

/**
 * The tolerance keeps a block whole across a hill; its edges, though, are where the pace first
 * and last reached the band — not the end of the warm-up or the start of the cool-down.
 */
function trimToBand(
  span: { start: number; end: number },
  pace: Array<number | null>,
  slowSecPerKm: number,
): { start: number; end: number } {
  const onPace = (i: number) => isSet(pace[i]) && pace[i]! <= slowSecPerKm;
  let { start, end } = span;
  while (start < end && !onPace(start)) {
    start++;
  }
  while (end > start && !onPace(end)) {
    end--;
  }
  return { start, end };
}

/** Pace between two samples, from the stream's own distance. */
function paceBetween(time: number[], distance: number[], from: number, to: number) {
  const meters = distance[to]! - distance[from]!;
  return meters > 0 ? Math.round(((time[to]! - time[from]!) / meters) * 1000) : null;
}

function classifyWorkSeconds(
  pace: Array<number | null>,
  time: number[],
  blocks: Array<{ start: number; end: number }>,
  band: RunPaceBand,
) {
  const tally = { inBandSec: 0, slowerSec: 0, fasterSec: 0 };
  for (const { start, end } of blocks) {
    for (let i = start + 1; i <= end; i++) {
      const p = pace[i];
      const dt = time[i]! - time[i - 1]!;
      if (!isSet(p)) {
        continue;
      }
      if (p > band.slowSecPerKm) {
        tally.slowerSec += dt;
      } else if (p < band.fastSecPerKm) {
        tally.fasterSec += dt;
      } else {
        tally.inBandSec += dt;
      }
    }
  }
  return tally;
}

/** Reads the work out of a run's time and cumulative-distance streams. */
export function summarizeRunWork(input: {
  time: number[];
  distance: number[];
  target: RunWorkTarget;
}): RunWorkSummary | null {
  const { time, distance, target } = input;
  if (time.length < 2 || time.length !== distance.length) {
    return null;
  }
  const pace = rollingPace(time, distance);
  const ceiling = target.band.slowSecPerKm + WORK_TOLERANCE_SEC_PER_KM;
  const isWork = pace.map((p) => isSet(p) && p <= ceiling);
  const mergeGap = target.intervals ? INTERVAL_MERGE_GAP_SEC : CONTINUOUS_MERGE_GAP_SEC;
  const spans = workSpans(isWork, time, mergeGap)
    .map((span) => trimToBand(span, pace, target.band.slowSecPerKm))
    .filter((span) => time[span.end]! - time[span.start]! >= MIN_BLOCK_SEC)
    // The rolling minute lags the effort: a block starts a window before its first fast sample.
    .map(({ start, end }) => ({
      start: Math.max(
        0,
        time.findIndex((t) => t >= time[start]! - ROLLING_WINDOW_SEC),
      ),
      end,
    }));

  const blocks = spans.map(({ start, end }) => ({
    startSec: time[start]!,
    endSec: time[end]!,
    paceSecPerKm: paceBetween(time, distance, start, end) ?? 0,
  }));
  const workSec = blocks.reduce((sum, b) => sum + b.endSec - b.startSec, 0);
  const workMeters = spans.reduce((sum, s) => sum + distance[s.end]! - distance[s.start]!, 0);
  const [first] = spans;

  return {
    target,
    blocks,
    workSec,
    workPaceSecPerKm: workMeters > 0 ? Math.round((workSec / workMeters) * 1000) : null,
    ...classifyWorkSeconds(pace, time, spans, target.band),
    leadInSec: first ? time[first.start]! - time[0]! : 0,
    leadInPaceSecPerKm:
      first && first.start > 0 ? paceBetween(time, distance, 0, first.start) : null,
  };
}

/** Where the work pace sits against the band: 0 inside, signed seconds per km outside. */
export function runPaceGap(summary: RunWorkSummary): number | null {
  const pace = summary.workPaceSecPerKm;
  if (!isSet(pace)) {
    return null;
  }
  const { fastSecPerKm, slowSecPerKm } = summary.target.band;
  return Math.max(0, pace - slowSecPerKm) - Math.max(0, fastSecPerKm - pace);
}

export function fmtPace(secPerKm: number): string {
  const rounded = Math.round(secPerKm);
  return `${Math.floor(rounded / 60)}:${String(rounded % 60).padStart(2, '0')}/km`;
}

const fmtMin = (seconds: number) => `${Math.round(seconds / 60)} min`;
const fmtClock = (seconds: number) =>
  `${Math.floor(seconds / 60)}'${String(Math.round(seconds % 60)).padStart(2, '0')}`;

/** The work, as the compliance prompt reads it. */
export function describeRunWork(summary: RunWorkSummary): string {
  const { band, plannedWorkSec } = summary.target;
  const lines = [
    `Cible des étapes de travail (celle affichée par la montre) : ${fmtPace(band.fastSecPerKm)} à ${fmtPace(band.slowSecPerKm)}`,
    isSet(plannedWorkSec) ? `Travail prévu : ${fmtMin(plannedWorkSec)}` : null,
  ];
  if (summary.blocks.length === 0) {
    lines.push(
      `Aucun bloc ≥ 2 min détecté à moins de ${WORK_TOLERANCE_SEC_PER_KM} s/km de la cible : l'allure cible n'a pas été tenue.`,
    );
    return lines.filter(Boolean).join('\n');
  }
  lines.push(
    `Échauffement avant le premier bloc : ${fmtMin(summary.leadInSec)}${isSet(summary.leadInPaceSecPerKm) ? ` à ${fmtPace(summary.leadInPaceSecPerKm)}` : ''}`,
    `Travail détecté : ${fmtMin(summary.workSec)}${isSet(summary.workPaceSecPerKm) ? ` à ${fmtPace(summary.workPaceSecPerKm)} de moyenne` : ''}`,
    `Sur ce travail (allure glissante 1 min) : ${fmtMin(summary.inBandSec)} dans la cible, ${fmtMin(summary.slowerSec)} plus lent, ${fmtMin(summary.fasterSec)} plus rapide`,
    ...summary.blocks.map(
      (b, i) =>
        `- Bloc ${i + 1} : ${fmtClock(b.startSec)} → ${fmtClock(b.endSec)} · ${fmtMin(b.endSec - b.startSec)} · ${fmtPace(b.paceSecPerKm)}`,
    ),
  );
  return lines.filter(Boolean).join('\n');
}
