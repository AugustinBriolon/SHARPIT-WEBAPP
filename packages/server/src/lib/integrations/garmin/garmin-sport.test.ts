import { describe, expect, it } from 'vitest';
import { ActivityType } from '@prisma/client';
import type { IActivity } from '@flow-js/garmin-connect/dist/garmin/types/activity';
import { mapGarminSportType } from '@sharpit/server/adapters/garmin-activity-adapter';
import {
  buildGarminActivityData,
  garminEnrichmentUpdate,
  mapGarminType,
} from '@sharpit/server/lib/integrations/garmin/garmin-activities';
import { activityMergePatch } from '@sharpit/server/lib/activity/list/activity-merge-policy';
import { pushedActivityToConnect } from '@sharpit/server/lib/integrations/garmin/garmin-push-mappers';
import {
  garminMeasures,
  garminSportKey,
} from '@sharpit/server/lib/integrations/garmin/garmin-sport';

const NO_EVALUATION = { rpe: null, feeling: null, notes: null };

/** A match as the Activity API pushes it. */
const match = pushedActivityToConnect({
  activityId: 1,
  activityName: 'Town Football',
  activityType: 'SOCCER',
  startTimeInSeconds: 1_798_197_316,
  startTimeOffsetInSeconds: 3_600,
  durationInSeconds: 1_826,
  distanceInMeters: 841.95,
  activeKilocalories: 177,
  averageHeartRateInBeatsPerMinute: 147,
  maxHeartRateInBeatsPerMinute: 165,
  maxSpeedInMetersPerSecond: 4.413,
}) as IActivity;

describe('garminSportKey', () => {
  it.each([
    ['SOCCER', 'soccer'],
    ['TENNIS_V2', 'tennis'],
    ['SNOWBOARDING_WS', 'snowboarding'],
    ['PADDELBALL', 'padel'],
    ['OTHER', null],
    ['', null],
    [undefined, null],
  ])('%s is %s', (raw, key) => {
    expect(garminSportKey(raw)).toBe(key);
  });
});

describe('a sport SharpIt does not plan', () => {
  it('keeps its name and its measures beside the coarse type', () => {
    const data = buildGarminActivityData(match, NO_EVALUATION, mapGarminType('soccer')!);

    expect(data.type).toBe(ActivityType.OTHER);
    expect(data.sport).toBe('soccer');
    expect(data.measures).toEqual({
      distanceM: 841.95,
      avgHr: 147,
      maxHr: 165,
      maxSpeedMps: 4.413,
      calories: 177,
    });
  });

  it('erases nothing when a later push carries no measure', () => {
    const bare = { ...match, activityType: { typeKey: 'soccer' } } as unknown as IActivity;
    for (const key of ['distance', 'averageHR', 'maxHR', 'maxSpeed', 'calories']) {
      (bare as unknown as Record<string, unknown>)[key] = null;
    }
    expect(garminMeasures(bare)).toBeUndefined();
  });

  it('lands on a session another source leads', () => {
    const update = garminEnrichmentUpdate(match, NO_EVALUATION, ActivityType.OTHER, null);
    const patch = activityMergePatch({ title: 'Foot' }, update, false, [
      'garminId',
      'source',
      'sport',
      'measures',
    ]);

    expect(patch).toMatchObject({ sport: 'soccer', measures: { maxHr: 165 } });
    expect(patch.title).toBeUndefined();
  });
});

describe('sports filed as « other » by their spelling', () => {
  it.each([
    ['road_biking', ActivityType.BIKE],
    ['downhill_biking', ActivityType.BIKE],
    ['enduro_mtb', ActivityType.BIKE],
    ['bmx', ActivityType.BIKE],
    ['casual_walking', ActivityType.HIKE],
    ['speed_walking', ActivityType.HIKE],
    ['rucking', ActivityType.HIKE],
    ['wheelchair_push_run', ActivityType.OTHER],
    ['soccer', ActivityType.OTHER],
  ])('%s is %s', (key, type) => {
    expect(mapGarminType(key)).toBe(type);
  });

  it('counts a road ride as a ride for the load', () => {
    expect(mapGarminSportType('road_biking')).toBe('BIKE');
    expect(mapGarminSportType('enduro_mtb')).toBe('MTB');
    expect(mapGarminSportType('soccer')).toBe('OTHER');
  });
});

describe('the watch behind a session', () => {
  const recorded = (deviceName: unknown) =>
    garminMeasures({ calories: 100, deviceName } as unknown as Parameters<
      typeof garminMeasures
    >[0]);

  it('is kept by its name, for the credit Garmin asks for', () => {
    expect(recorded('Garmin Forerunner 955')?.device).toBe('Garmin Forerunner 955');
  });

  it.each(['unknown', '', null, undefined])('is left out when Garmin gives %s', (name) => {
    expect(recorded(name)).toEqual({ calories: 100 });
  });
});
