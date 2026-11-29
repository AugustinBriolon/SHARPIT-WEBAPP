import { prisma } from '@sharpit/db/client';
import {
  decodeFit,
  selfEvaluationFromMessages,
} from '@sharpit/server/lib/integrations/garmin/garmin-fit-evaluation';
import { readSwimLengths } from '@sharpit/server/lib/integrations/garmin/garmin-fit-swim';
import { getValidGarminAccessToken } from '@sharpit/server/lib/integrations/garmin/garmin-sync';

type Json = Record<string, unknown>;

/** The one host the athlete's bearer token is ever sent to. */
const GARMIN_FILE_HOST = 'apis.garmin.com';
const DOWNLOAD_TIMEOUT_MS = 20_000;

async function downloadFit(callbackUrl: string, accessToken: string): Promise<Uint8Array> {
  const url = new URL(callbackUrl);
  if (url.protocol !== 'https:' || url.hostname !== GARMIN_FILE_HOST) {
    throw new Error('Garmin file URL refused');
  }
  const response = await fetch(url, {
    headers: { Authorization: `Bearer ${accessToken}` },
    signal: AbortSignal.timeout(DOWNLOAD_TIMEOUT_MS),
  });
  if (!response.ok) {
    throw new Error(`Garmin file download ${response.status}`);
  }
  return new Uint8Array(await response.arrayBuffer());
}

/**
 * Activity Files: the FIT of a session carries what the summaries leave out — the effort and
 * the feel the athlete answered on the watch, and a pool swim's lengths. The answers fill the
 * activity's RPE and feeling only where it has none, so what the athlete wrote in SharpIt always
 * stands; the lengths, with the sets and swolf they give, are written once on its swim metrics. A
 * file that arrives before its activity throws, and the inbox replays the row.
 */
export async function processActivityFiles(athleteId: string, items: Json[]): Promise<void> {
  let accessToken: string | null = null;
  for (const item of items) {
    if (
      item.fileType !== 'FIT' ||
      typeof item.callbackURL !== 'string' ||
      item.activityId === undefined ||
      item.activityId === null
    ) {
      continue;
    }
    const activity = await prisma.activity.findFirst({
      where: { athleteId, garminId: String(item.activityId) },
      select: {
        id: true,
        type: true,
        rpe: true,
        feeling: true,
        swimMetrics: { select: { lengths: true } },
      },
    });
    if (!activity) {
      throw new Error('Garmin file arrived before its activity');
    }
    const wantsAnswers = activity.rpe === null || activity.feeling === null;
    const wantsLengths = activity.type === 'SWIM' && !activity.swimMetrics?.lengths;
    if (!wantsAnswers && !wantsLengths) {
      continue;
    }
    accessToken ??= await getValidGarminAccessToken(athleteId);
    const messages = decodeFit(await downloadFit(item.callbackURL, accessToken));
    if (wantsAnswers) {
      const { rpe, feeling } = selfEvaluationFromMessages(messages);
      const data = {
        ...(activity.rpe === null && rpe !== null ? { rpe } : {}),
        ...(activity.feeling === null && feeling !== null ? { feeling } : {}),
      };
      if (Object.keys(data).length > 0) {
        await prisma.activity.update({ where: { id: activity.id }, data });
      }
    }
    const swim = wantsLengths
      ? readSwimLengths(messages?.lengthMesgs, messages?.sessionMesgs?.[0])
      : null;
    if (swim) {
      const metrics = { lengths: swim.lengths as object[], sets: swim.sets, swolf: swim.swolf };
      await prisma.swimMetrics.upsert({
        where: { activityId: activity.id },
        create: { activityId: activity.id, ...metrics },
        update: metrics,
      });
    }
  }
}
