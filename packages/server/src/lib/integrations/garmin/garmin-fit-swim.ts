/** One length of a pool swim, as the watch recorded it. Stored on `SwimMetrics.lengths`. */
export interface SwimLength {
  /** Seconds from the session's start. */
  startSec: number;
  /** The length's own time; an idle length is a rest at the wall. */
  durationSec: number;
  distanceM: number;
  active: boolean;
  strokes: number | null;
  /** The FIT profile's word: freestyle, backstroke, breaststroke, butterfly, drill, mixed, im. */
  stroke: string | null;
}

/** What a pool swim adds to its summary: the lengths, its sets and its mean swolf. */
export interface SwimReading {
  lengths: SwimLength[];
  sets: number;
  swolf: number | null;
}

/** A FIT date: the SDK gives a Date, or seconds from the FIT epoch (1989-12-31) when not converted. */
type FitDate = Date | number | string;
const FIT_EPOCH_MS = 631_065_600_000;

function fitMs(value: FitDate | undefined): number | null {
  if (value instanceof Date) {
    return value.getTime();
  }
  return typeof value === 'number' ? FIT_EPOCH_MS + value * 1000 : null;
}

interface FitLength {
  startTime?: FitDate;
  totalTimerTime?: number;
  totalElapsedTime?: number;
  totalStrokes?: number;
  swimStroke?: string | number;
  lengthType?: string | number;
}

/**
 * Reads a pool swim out of a decoded FIT: each length (active or a rest), timed from the
 * session's start, the pool's length as its distance. A set is a run of active lengths between
 * rests; the swolf is a length's seconds plus its strokes, averaged over the active lengths that
 * counted their strokes. Null when the file holds no lengths (open water, another sport).
 */
export function readSwimLengths(
  lengthMesgs: FitLength[] | undefined,
  session: { startTime?: FitDate; poolLength?: number } | undefined,
): SwimReading | null {
  const poolLength = session?.poolLength;
  if (!lengthMesgs?.length || !poolLength || poolLength <= 0) {
    return null;
  }
  const start = fitMs(session?.startTime) ?? fitMs(lengthMesgs[0].startTime) ?? 0;
  const lengths = lengthMesgs.map((mesg): SwimLength => {
    const active = mesg.lengthType === 'active' || mesg.lengthType === 1;
    return {
      startSec: Math.max(0, Math.round(((fitMs(mesg.startTime) ?? start) - start) / 1000)),
      durationSec: Math.round((mesg.totalTimerTime ?? mesg.totalElapsedTime ?? 0) * 10) / 10,
      distanceM: active ? poolLength : 0,
      active,
      strokes: active && typeof mesg.totalStrokes === 'number' ? mesg.totalStrokes : null,
      stroke: active && typeof mesg.swimStroke === 'string' ? mesg.swimStroke : null,
    };
  });

  let sets = 0;
  lengths.forEach((length, index) => {
    if (length.active && !lengths[index - 1]?.active) {
      sets += 1;
    }
  });
  const swolfs = lengths
    .filter((length) => length.active && length.strokes !== null && length.durationSec > 0)
    .map((length) => length.durationSec + (length.strokes ?? 0));
  const swolf = swolfs.length
    ? Math.round(swolfs.reduce((sum, value) => sum + value, 0) / swolfs.length)
    : null;
  return { lengths, sets, swolf };
}
