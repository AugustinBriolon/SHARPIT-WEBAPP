import { prisma } from '@sharpit/db/client';
import { visibleActivityWhere } from '@sharpit/app/lib/query/activity-include';

/** One logged block of sets, with the day it was done. */
export type StrengthSetRow = {
  exercise: string;
  exerciseCatalogId: string | null;
  sets: number;
  reps: number;
  weightKg: number | null;
  durationSec: number | null;
  notes: string | null;
  /** WARMUP | DROP | FAILURE, null for a working set (ADR-163). */
  kind?: string | null;
  rpe?: number | null;
  date: Date;
};

/** What the athlete last did on an exercise, and their best — the next session's defaults. */
export type StrengthExerciseHistory = {
  name: string;
  catalogId: string | null;
  note: string | null;
  /** The standing note the athlete keeps on this exercise (ADR-146), not one session's note. */
  athleteNote: string | null;
  sessions: number;
  last: {
    date: string;
    sets: number;
    reps: number;
    weightKg: number | null;
    durationSec: number | null;
  };
  best: { weightKg: number | null; reps: number | null; durationSec: number | null };
};

/** « Développé couché » and « developpe  couche » are one exercise. */
export function exerciseKey(name: string): string {
  return name.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();
}

/**
 * Groups the logged sets by exercise, most recently done first. The name shown is the one last
 * written; the best load keeps the repetitions it was lifted for.
 */
export function summarizeExerciseHistory(rows: StrengthSetRow[]): StrengthExerciseHistory[] {
  // A warm-up sets neither the next load nor a best (ADR-163).
  const sorted = rows
    .filter((row) => row.kind !== 'WARMUP')
    .sort((a, b) => b.date.getTime() - a.date.getTime());
  const byKey = new Map<string, StrengthExerciseHistory & { days: Set<string> }>();

  for (const row of sorted) {
    const key = exerciseKey(row.exercise);
    if (!key) {
      continue;
    }
    const day = row.date.toISOString().slice(0, 10);
    let entry = byKey.get(key);
    if (!entry) {
      entry = {
        name: row.exercise.trim(),
        catalogId: row.exerciseCatalogId,
        note: null,
        athleteNote: null,
        sessions: 0,
        last: {
          date: day,
          sets: row.sets,
          reps: row.reps,
          weightKg: row.weightKg,
          durationSec: row.durationSec,
        },
        best: { weightKg: null, reps: null, durationSec: null },
        days: new Set(),
      };
      byKey.set(key, entry);
    }
    entry.days.add(day);
    entry.catalogId ??= row.exerciseCatalogId;
    entry.note ??= row.notes?.trim() || null;
    if (row.weightKg !== null && row.weightKg > 0 && row.weightKg > (entry.best.weightKg ?? 0)) {
      entry.best.weightKg = row.weightKg;
      entry.best.reps = row.reps;
    }
    if (
      row.durationSec !== null &&
      row.durationSec > 0 &&
      row.durationSec > (entry.best.durationSec ?? 0)
    ) {
      entry.best.durationSec = row.durationSec;
    }
  }

  return [...byKey.values()].map(({ days, ...entry }) => ({ ...entry, sessions: days.size }));
}

/** Puts each standing note on its exercise, matched by `exerciseKey`. */
export function attachAthleteNotes(
  history: StrengthExerciseHistory[],
  notes: readonly { exerciseKey: string; note: string }[],
): StrengthExerciseHistory[] {
  const byKey = new Map(notes.map((n) => [n.exerciseKey, n.note]));
  // shortcut: a note on an exercise never logged stays hidden until its first set is saved.
  return history.map((entry) => ({
    ...entry,
    athleteNote: byKey.get(exerciseKey(entry.name)) ?? null,
  }));
}

/** Every exercise the athlete has logged, with its last and best figures and standing note. */
export async function loadExerciseHistory(athleteId: string): Promise<StrengthExerciseHistory[]> {
  const [sets, notes] = await Promise.all([
    loadStrengthSetRows(athleteId),
    loadAthleteNotes(athleteId),
  ]);
  return attachAthleteNotes(summarizeExerciseHistory(sets), notes);
}

function loadAthleteNotes(athleteId: string) {
  return prisma.athleteExerciseNote.findMany({
    where: { athleteId },
    select: { exerciseKey: true, note: true },
  });
}

export const MAX_EXERCISE_NAME = 120;
export const MAX_EXERCISE_NOTE = 500;

/** Writes, replaces or (empty text) removes the athlete's standing note on one exercise. */
export async function saveAthleteExerciseNote(
  athleteId: string,
  name: string,
  note: string,
): Promise<void> {
  const key = exerciseKey(name);
  const text = note.trim().slice(0, MAX_EXERCISE_NOTE);
  if (!text) {
    await prisma.athleteExerciseNote.deleteMany({ where: { athleteId, exerciseKey: key } });
    return;
  }
  const label = name.trim().slice(0, MAX_EXERCISE_NAME);
  await prisma.athleteExerciseNote.upsert({
    where: { athleteId_exerciseKey: { athleteId, exerciseKey: key } },
    create: { athleteId, exerciseKey: key, name: label, note: text },
    update: { name: label, note: text },
  });
}

async function loadStrengthSetRows(athleteId: string): Promise<StrengthSetRow[]> {
  const sets = await prisma.strengthSet.findMany({
    where: { activity: { athleteId, ...visibleActivityWhere } },
    select: {
      exercise: true,
      exerciseCatalogId: true,
      sets: true,
      reps: true,
      weightKg: true,
      durationSec: true,
      notes: true,
      kind: true,
      rpe: true,
      activity: { select: { date: true } },
    },
    // Newest first and, within a session, its last block first: `last` is what was finished on
    // (an exercise is saved as one block per run of identical sets, ADR-162).
    orderBy: [
      { activity: { date: 'desc' } },
      { activity: { createdAt: 'desc' } },
      { order: 'desc' },
    ],
    // Two years of a daily lifter stay well under this; older sets no longer set a default.
    take: 5000,
  });
  return sets.map(({ activity, ...set }) => ({ ...set, date: activity.date }));
}

/** One day an exercise was done: its blocks of sets and what they add up to. */
export type ExerciseSession = {
  date: string;
  blocks: {
    sets: number;
    reps: number;
    weightKg: number | null;
    durationSec: number | null;
    /** WARMUP | DROP | FAILURE, null for a working set (ADR-163). */
    kind: string | null;
  }[];
  bestWeightKg: number | null;
  bestDurationSec: number | null;
  volumeKg: number;
};

/** The progression screen shows a year of a weekly lifter; older days add nothing to read. */
const PROGRESSION_SESSION_LIMIT = 60;

/** The days one exercise was done, oldest first, read under its folded name. */
export function summarizeExerciseSessions(rows: StrengthSetRow[], name: string): ExerciseSession[] {
  const key = exerciseKey(name);
  const byDay = new Map<string, ExerciseSession>();
  // Rows come newest first, last block first; a day lists its blocks in the order done.
  for (const row of [...rows].reverse()) {
    if (exerciseKey(row.exercise) !== key) {
      continue;
    }
    const date = row.date.toISOString().slice(0, 10);
    const session = byDay.get(date) ?? {
      date,
      blocks: [],
      bestWeightKg: null,
      bestDurationSec: null,
      volumeKg: 0,
    };
    byDay.set(date, session);
    const { sets, reps, weightKg, durationSec } = row;
    const kind = row.kind ?? null;
    session.blocks.push({ sets, reps, weightKg, durationSec, kind });
    // A warm-up is listed, never counted in the day's best or volume.
    if (kind === 'WARMUP') {
      continue;
    }
    if (weightKg !== null && weightKg > 0) {
      session.bestWeightKg = Math.max(session.bestWeightKg ?? 0, weightKg);
      session.volumeKg += sets * reps * weightKg;
    }
    if (durationSec !== null && durationSec > 0) {
      session.bestDurationSec = Math.max(session.bestDurationSec ?? 0, durationSec);
    }
  }
  return [...byDay.values()]
    .sort((a, b) => a.date.localeCompare(b.date))
    .slice(-PROGRESSION_SESSION_LIMIT);
}

export async function loadExerciseSessions(
  athleteId: string,
  name: string,
): Promise<ExerciseSession[]> {
  return summarizeExerciseSessions(await loadStrengthSetRows(athleteId), name);
}

/** What one day of an exercise came to: its heaviest working sets and how they felt. */
export type LiftDay = {
  /** yyyy-MM-dd */
  date: string;
  exercise: string;
  exerciseCatalogId: string | null;
  sets: number;
  /** The fewest repetitions done at the day's load: what every set held. */
  reps: number;
  weightKg: number | null;
  durationSec: number | null;
  /** The hardest the athlete rated those sets, null when unrated. */
  rpe: number | null;
};

/** The working sets at the day's top load, folded into one line a day and exercise. */
export function summarizeLiftDays(rows: readonly StrengthSetRow[]): LiftDay[] {
  const byDay = new Map<string, StrengthSetRow[]>();
  for (const row of rows) {
    // A drop set is lighter by design, a warm-up is not work (ADR-163).
    if (row.kind === 'WARMUP' || row.kind === 'DROP') {
      continue;
    }
    const key = `${row.date.toISOString().slice(0, 10)}|${exerciseKey(row.exercise)}`;
    byDay.set(key, [...(byDay.get(key) ?? []), row]);
  }
  return [...byDay.values()].map((blocks) => {
    const top = Math.max(...blocks.map((block) => block.weightKg ?? 0));
    const work = blocks.filter((block) => (block.weightKg ?? 0) === top);
    const efforts = work.flatMap((block) => {
      const rpe = block.rpe ?? (block.kind === 'FAILURE' ? 10 : null);
      return rpe === null ? [] : [rpe];
    });
    const holds = work.flatMap((block) => (block.durationSec ? [block.durationSec] : []));
    return {
      date: work[0].date.toISOString().slice(0, 10),
      exercise: work[0].exercise,
      exerciseCatalogId: work[0].exerciseCatalogId,
      sets: work.reduce((sum, block) => sum + block.sets, 0),
      reps: Math.min(...work.map((block) => block.reps)),
      weightKg: top > 0 ? top : null,
      durationSec: holds.length > 0 ? Math.min(...holds) : null,
      rpe: efforts.length > 0 ? Math.max(...efforts) : null,
    };
  });
}

/** What the week engine starts the next loads from. */
export async function loadLiftDays(athleteId: string): Promise<LiftDay[]> {
  return summarizeLiftDays(await loadStrengthSetRows(athleteId));
}

/** The heaviest load lifted on each exercise, by normalised name — what the plan gate checks. */
export function strengthBestKg(
  history: readonly StrengthExerciseHistory[],
): Record<string, number> {
  return Object.fromEntries(
    history.flatMap((entry) =>
      entry.best.weightKg !== null ? [[exerciseKey(entry.name), entry.best.weightKg]] : [],
    ),
  );
}

export async function loadStrengthBestKg(athleteId: string): Promise<Record<string, number>> {
  return strengthBestKg(await loadExerciseHistory(athleteId));
}
