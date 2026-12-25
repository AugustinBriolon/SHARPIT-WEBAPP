import type { AthleteLocale } from '@sharpit/shared/locale';
import type { SprintChoice } from '@sharpit/app/lib/training-availability/types';
import type { AthleteLevel } from './coach-knowledge';
import {
  prescriptionLoad,
  prescriptionMinutes,
  type EngineBlock,
  type EnginePrescription,
  type EngineStep,
} from './session-library';
import { sprintCopy, strideCopy } from './week-engine-copy';

/**
 * Speed work (ADR-234), only when the athlete asked for it: strides at the end of an easy run, then
 * short hill sprints once strides are a habit. A sprint takes the place of a hard run, it never adds
 * one: light for the heart, it is a hard day for the muscles.
 *
 * Pure: what the week looks like comes in, the session comes out.
 */

/** Speed sessions already done, oldest first. */
export type SpeedLog = readonly { date: string; kind: 'SPRINT' | 'STRIDES' }[];
export type SpeedAsk = { choice: SprintChoice; done: SpeedLog };

export type SpeedSession = {
  prescription: EnginePrescription;
  minutes: number;
  load: number;
  title: string;
  rationale: string;
};

/** Stride sessions done before the first sprint: the legs meet speed relaxed first. */
export const STRIDES_BEFORE_SPRINTS = 3;
const SPRINT_SECONDS = 8;
/** Two weeks without a sprint: a step back. */
const LAPSE_DAYS = 16;
/** Sprints in a session, by how many were done: one or two more at a time, up to the level's cap. */
const SPRINT_STEPS: Record<Exclude<AthleteLevel, 'novice'>, readonly number[]> = {
  intermediate: [4, 5, 6, 7, 8],
  advanced: [4, 6, 8],
  elite: [6, 8, 10],
};

const daysBetween = (from: string, to: string) =>
  (Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000;

const fast = (seconds: number, notes: string): EngineStep => ({
  kind: 'interval',
  minutes: seconds / 60,
  noTarget: true,
  notes,
});

export function sprintsEarned(ask: SpeedAsk): boolean {
  const strides = ask.done.filter((entry) => entry.kind === 'STRIDES').length;
  return (
    ask.choice === 'hills' &&
    (strides >= STRIDES_BEFORE_SPRINTS || ask.done.some((entry) => entry.kind === 'SPRINT'))
  );
}

/** How many sprints this session holds, from those already done. */
export function sprintCount(done: SpeedLog, level: AthleteLevel, date: string): number {
  if (level === 'novice') {
    return 0;
  }
  const sprints = done.filter((entry) => entry.kind === 'SPRINT');
  const last = sprints.at(-1);
  const lapsed = !!last && daysBetween(last.date, date) > LAPSE_DAYS;
  const steps = SPRINT_STEPS[level];
  const at = Math.max(0, sprints.length - (lapsed ? 2 : 0));
  return steps[Math.min(at, steps.length - 1)];
}

/**
 * The whole session: twenty-five minutes of preparation before the first sprint — easy running,
 * drills, build-ups — then sprints of eight seconds uphill, more than two minutes apart, and an easy
 * way home. The hill keeps the speed, and what the hamstrings take, lower than the flat.
 */
export function hillSprintSession(count: number, locale: AthleteLocale): SpeedSession {
  const copy = sprintCopy(locale);
  const prescription: EnginePrescription = {
    focus: 'SPRINT',
    blocks: [
      { steps: [{ kind: 'warmup', minutes: 15, notes: copy.jog }] },
      { steps: [{ kind: 'warmup', minutes: 6, notes: copy.drills }] },
      {
        times: 3,
        steps: [
          { kind: 'warmup', minutes: 0.25, notes: copy.buildUp },
          { kind: 'rest', minutes: 1.25, notes: copy.walk },
        ],
      },
      {
        times: count,
        steps: [
          fast(SPRINT_SECONDS, copy.sprint),
          { kind: 'rest', minutes: 2.25, notes: copy.walkDown },
        ],
      },
      { steps: [{ kind: 'cooldown', minutes: 10, notes: copy.home }] },
    ],
  };
  return {
    prescription,
    minutes: Math.round(prescriptionMinutes(prescription)),
    load: prescriptionLoad(prescription),
    title: copy.title(count, SPRINT_SECONDS),
    rationale: copy.why,
  };
}

const STRIDE_MINUTES = 20 / 60;
const STRIDE_WALK_MINUTES = 70 / 60;
/** What must stay of the easy running once the strides take their minutes. */
const MIN_EASY_MINUTES = 15;

/** An easy run that ends on strides, of the same length; null when it is too short for them. */
export function withStrides(
  prescription: EnginePrescription,
  done: SpeedLog,
  locale: AthleteLocale,
): EnginePrescription | null {
  const sessions = done.filter((entry) => entry.kind === 'STRIDES').length;
  const times = sessions < 2 ? 4 : 6;
  const { blocks } = prescription;
  const taken = times * (STRIDE_MINUTES + STRIDE_WALK_MINUTES);
  const main = blocks.findIndex(
    (block) =>
      (block.times ?? 1) === 1 && block.steps.length === 1 && block.steps[0].kind === 'interval',
  );
  const left = main < 0 ? 0 : blocks[main].steps[0].minutes - taken;
  if (left < MIN_EASY_MINUTES || blocks.at(-1)?.steps[0].kind !== 'cooldown') {
    return null;
  }
  const copy = strideCopy(locale);
  const strides: EngineBlock = {
    times,
    steps: [
      fast(STRIDE_MINUTES * 60, copy.stride),
      { kind: 'recovery', minutes: STRIDE_WALK_MINUTES, notes: copy.walk },
    ],
  };
  return {
    ...prescription,
    blocks: blocks.flatMap((block, index) =>
      index === main ? [{ steps: [{ ...block.steps[0], minutes: left }] }, strides] : [block],
    ),
  };
}
