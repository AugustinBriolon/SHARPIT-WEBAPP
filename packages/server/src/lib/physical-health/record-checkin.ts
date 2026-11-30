import { syncPhysicalConditionObservation } from '@sharpit/server/lib/observation/manual-observation-sync';
import { syncConditionFromNote } from '@sharpit/server/lib/physical-health/sync-condition';
import { addPhysicalCheckin } from '@sharpit/server/lib/queries';

/**
 * A reading of a declared zone, with what follows from it: the observation the twin reads and
 * the condition the plan protects. One path for the zone's own check-in and the post-session
 * question, so a reading means the same wherever it is given. Null when the note is not the
 * athlete's.
 */
export async function recordPhysicalCheckin(
  athleteId: string,
  noteId: string,
  data: Parameters<typeof addPhysicalCheckin>[2],
) {
  const note = await addPhysicalCheckin(athleteId, noteId, data);
  if (note) {
    await Promise.all([syncPhysicalConditionObservation(note), syncConditionFromNote(note)]);
  }
  return note;
}
