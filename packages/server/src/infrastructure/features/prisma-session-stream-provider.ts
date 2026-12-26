import { ActivityType, type HrZoneMethod, type PrismaClient } from '@prisma/client';
import { isSet } from '@sharpit/shared/value';
import type { ExtractionContext } from '@sharpit/core/features/context';
import type { SessionStreamProvider } from '@sharpit/core/features/engine';
import type { SessionObservation } from '@sharpit/core/observation/types';
import { sampledTrimpTss } from '@sharpit/core/features/extractors/session-extractor';
import {
  analyzeActivityStreams,
  hrZoneMethodForDay,
  resolveThresholds,
  type AthleteThresholds,
} from '@sharpit/app/lib/activity/detail/activity-analysis';
import type { RawStreams } from '@sharpit/server/lib/streams/streams';

const SPORT_TO_ACTIVITY_TYPE: Partial<Record<SessionObservation['sportType'], ActivityType>> = {
  RUN: ActivityType.RUN,
  TRAIL_RUN: ActivityType.RUN,
  BIKE: ActivityType.BIKE,
  MTB: ActivityType.BIKE,
  SWIM: ActivityType.SWIM,
  OPEN_WATER: ActivityType.SWIM,
  STRENGTH: ActivityType.STRENGTH,
  YOGA: ActivityType.STRENGTH,
  TRIATHLON: ActivityType.TRIATHLON,
};

function toActivityType(sportType: SessionObservation['sportType']): ActivityType {
  return SPORT_TO_ACTIVITY_TYPE[sportType] ?? ActivityType.OTHER;
}

function profileThresholdInput(ctx: ExtractionContext, hrZoneMethod: HrZoneMethod) {
  return {
    ftpW: ctx.ftpW ?? null,
    maxHr: ctx.maxHr ?? null,
    lthr: ctx.lthr ?? null,
    runThresholdPaceSecPerKm: ctx.runThresholdPaceSecPerKm ?? null,
    restingHr: ctx.restingHr ?? null,
    hrZoneMethod,
  };
}

function sessionAnalysisContext(session: SessionObservation) {
  return {
    type: toActivityType(session.sportType),
    durationSec: session.durationSec,
    bikeNormalizedPower: session.powerData?.normalizedPower ?? null,
    bikeIntensityFactor: session.powerData?.intensityFactor ?? null,
  };
}

function buildThresholds(
  ctx: ExtractionContext,
  raw: RawStreams,
  session: SessionObservation,
  hrZoneMethod: HrZoneMethod,
): AthleteThresholds {
  return resolveThresholds(
    profileThresholdInput(ctx, hrZoneMethod),
    raw,
    sessionAnalysisContext(session),
  );
}

function findSessionWhere(session: SessionObservation) {
  if (session.source === 'GARMIN' && session.externalId) {
    return { garminId: session.externalId };
  }
  if (session.source === 'STRAVA' && session.externalId) {
    return { stravaId: session.externalId };
  }
  if (session.source === 'MANUAL' && session.externalId?.startsWith('manual:activity:')) {
    return { id: session.externalId.replace('manual:activity:', '') };
  }
  return null;
}

function mapZonesToFiveBuckets(
  zones: Array<{ id: string; seconds: number }>,
): readonly [number, number, number, number, number] | null {
  if (zones.length === 0) {
    return null;
  }

  const buckets = [0, 0, 0, 0, 0];
  for (const zone of zones) {
    switch (zone.id) {
      case 'z1':
        buckets[0] += zone.seconds / 60;
        break;
      case 'z2':
        buckets[1] += zone.seconds / 60;
        break;
      case 'z3':
        buckets[2] += zone.seconds / 60;
        break;
      case 'z4':
        buckets[3] += zone.seconds / 60;
        break;
      default:
        buckets[4] += zone.seconds / 60;
        break;
    }
  }

  return buckets.map((v) => Number(v.toFixed(1))) as [number, number, number, number, number];
}

function computeLoadFactors(
  timeInZones: readonly [number, number, number, number, number] | null,
  durationSec: number,
): { aerobicLoadFactor: number | null; anaerobicLoadFactor: number | null } {
  if (timeInZones === undefined || timeInZones === null) {
    return { aerobicLoadFactor: null, anaerobicLoadFactor: null };
  }

  const durationMin = Math.max(durationSec / 60, 1);
  return {
    aerobicLoadFactor: Number(((timeInZones[0] + timeInZones[1]) / durationMin || 0).toFixed(3)),
    anaerobicLoadFactor: Number(((timeInZones[3] + timeInZones[4]) / durationMin || 0).toFixed(3)),
  };
}

function buildStreamResult(
  analysis: NonNullable<ReturnType<typeof analyzeActivityStreams>>,
  session: SessionObservation,
  hrTrimpTss: number | null,
) {
  const zones = analysis.hr.zones.length > 0 ? analysis.hr.zones : (analysis.power?.zones ?? []);
  const timeInZones = mapZonesToFiveBuckets(zones);
  const { aerobicLoadFactor, anaerobicLoadFactor } = computeLoadFactors(
    timeInZones,
    session.durationSec,
  );

  return {
    aerobicLoadFactor,
    anaerobicLoadFactor,
    timeInZones,
    hrDriftPercent: analysis.hr.decouplingPct,
    paceVariabilityIndex: isSet(analysis.run?.paceVariabilityPct)
      ? Number((analysis.run.paceVariabilityPct / 100).toFixed(3))
      : null,
    hrTrimpTss,
  };
}

function sampledHeartRateLoad(
  raw: RawStreams,
  ctx: ExtractionContext,
  durationSec: number,
): number | null {
  if (!isSet(ctx.maxHr) || !isSet(ctx.restingHr)) {
    return null;
  }
  return sampledTrimpTss(
    raw.time ?? [],
    raw.heartrate ?? [],
    { maxHr: ctx.maxHr, restingHr: ctx.restingHr, lthr: ctx.lthr },
    durationSec,
  );
}

function analyzeSessionStream(
  activity: {
    type: ActivityType;
    duration: number;
    stream: { available: boolean; data: unknown };
  },
  session: SessionObservation,
  ctx: ExtractionContext,
  raw: RawStreams,
  hrZoneMethod: HrZoneMethod,
) {
  const thresholds = buildThresholds(ctx, raw, session, hrZoneMethod);
  return analyzeActivityStreams(raw, thresholds, {
    type: activity.type,
    durationSec: activity.duration,
    bikeNormalizedPower: session.powerData?.normalizedPower ?? null,
    bikeIntensityFactor: session.powerData?.intensityFactor ?? null,
  });
}

export class PrismaSessionStreamProvider implements SessionStreamProvider {
  constructor(private readonly prisma: PrismaClient) {}

  async streamCachedAt(session: SessionObservation, athleteId: string): Promise<Date | null> {
    const where = findSessionWhere(session);
    if (!where) {
      return null;
    }
    const activity = await this.prisma.activity.findFirst({
      where: { ...where, athleteId, stream: { available: true } },
      select: { stream: { select: { updatedAt: true } } },
    });
    return activity?.stream?.updatedAt ?? null;
  }

  async getSessionStream(session: SessionObservation, ctx: ExtractionContext) {
    const where = findSessionWhere(session);
    if (!where) {
      return null;
    }

    // Provider ids are unique per athlete, not across athletes: scope the match.
    const activity = await this.prisma.activity.findFirst({
      where: { ...where, athleteId: ctx.athleteId },
      select: {
        id: true,
        type: true,
        duration: true,
        stream: { select: { available: true, data: true } },
      },
    });

    if (!activity?.stream?.available || !activity.stream.data) {
      return null;
    }

    const { duration, type, stream } = activity;
    if (duration === null) {
      return null;
    }

    const raw = stream.data as unknown as RawStreams;
    const analysis = analyzeSessionStream(
      { type, duration, stream },
      session,
      ctx,
      raw,
      await this.hrZoneMethodOn(ctx.athleteId, ctx.trainingDayId),
    );
    if (!analysis) {
      return null;
    }

    return buildStreamResult(
      analysis,
      session,
      sampledHeartRateLoad(raw, ctx, session.durationSec),
    );
  }

  /** The zone method the athlete had on that day (ADR-165). */
  private async hrZoneMethodOn(athleteId: string, trainingDayId: string): Promise<HrZoneMethod> {
    const setting = await this.prisma.athleteProfile.findUnique({
      where: { id: athleteId },
      select: { hrZoneMethod: true, hrZoneMethodSince: true, hrZoneMethodBefore: true },
    });
    return hrZoneMethodForDay(setting, trainingDayId);
  }
}
