import { prisma } from '@sharpit/db/client';
import {
  assessFtpConfidence,
  meanOverBestWindow,
  type FtpConfidence,
  type FtpEvidence,
} from '@sharpit/app/lib/threshold/threshold-confidence';
import { filterRecordsForThresholdWindow } from '@sharpit/app/lib/threshold/threshold-estimates';
import { estimateFtp } from '@sharpit/app/lib/training/periodization/performance-predictor';
import type { RecordsPayload } from '@sharpit/app/lib/training/records/record-types';
import { resample1Hz } from '@sharpit/server/lib/training/records/records';

type EffortStreams = { time?: number[]; watts?: number[]; heartrate?: number[] };

/** Mean heart rate over the recording's best `seconds` of power; null without both signals. */
async function loadEffortHeartRate(activityId: string, seconds: number): Promise<number | null> {
  const stream = await prisma.activityStream.findFirst({
    where: { activityId, available: true },
    select: { data: true },
  });
  const raw = stream?.data as EffortStreams | null | undefined;
  if (!raw?.time?.length || !raw.watts?.length || !raw.heartrate?.length) {
    return null;
  }
  const watts = resample1Hz(raw.time, raw.watts);
  // A whole-ride effort is as long as the recording, give or take a pause.
  const window = Math.min(seconds, watts.length);
  return meanOverBestWindow(watts, resample1Hz(raw.time, raw.heartrate), window);
}

/** Reads the effort behind the FTP estimate of `records` and says whether it was near maximal. */
export async function assessRecordsFtpConfidence(
  records: RecordsPayload,
  maxHr: number | null,
  now: Date,
): Promise<FtpConfidence> {
  const { powerCurve, bikeEfforts } = filterRecordsForThresholdWindow(records, undefined, now);
  const effort = estimateFtp(powerCurve, bikeEfforts)?.effort;
  if (!effort?.date) {
    return { level: 'none' };
  }
  const evidence: FtpEvidence = {
    watts: effort.watts,
    seconds: effort.seconds,
    date: effort.date,
    avgHr: effort.activityId ? await loadEffortHeartRate(effort.activityId, effort.seconds) : null,
  };
  return assessFtpConfidence(evidence, maxHr);
}
