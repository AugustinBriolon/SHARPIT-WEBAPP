import { Encoder, Profile, type Mesg } from '@garmin/fitsdk';
import { describe, expect, it } from 'vitest';
import { decodeFit } from './garmin-fit-evaluation';
import { readSwimLengths } from './garmin-fit-swim';

const START = new Date('2026-11-24T17:10:44Z');
const at = (sec: number) => new Date(START.getTime() + sec * 1000);

function poolSwimFit(): Uint8Array {
  const encoder = new Encoder();
  encoder.onMesg(Profile.MesgNum.FILE_ID, {
    type: 'activity',
    manufacturer: 'garmin',
  } as unknown as Mesg);
  const lengths = [
    {
      startTime: at(0),
      totalTimerTime: 50,
      totalStrokes: 30,
      swimStroke: 'freestyle',
      lengthType: 'active',
    },
    {
      startTime: at(50),
      totalTimerTime: 54,
      totalStrokes: 32,
      swimStroke: 'freestyle',
      lengthType: 'active',
    },
    { startTime: at(104), totalTimerTime: 30, lengthType: 'idle' },
    {
      startTime: at(134),
      totalTimerTime: 60,
      totalStrokes: 34,
      swimStroke: 'backstroke',
      lengthType: 'active',
    },
  ];
  lengths.forEach((length, index) =>
    encoder.onMesg(Profile.MesgNum.LENGTH, { messageIndex: index, ...length } as unknown as Mesg),
  );
  encoder.onMesg(Profile.MesgNum.SESSION, {
    sport: 'swimming',
    subSport: 'lapSwimming',
    startTime: START,
    poolLength: 50,
  } as unknown as Mesg);
  return encoder.close();
}

describe('readSwimLengths', () => {
  it('reads each length of a pool swim from its FIT, rests included', () => {
    const messages = decodeFit(poolSwimFit());
    const swim = readSwimLengths(messages?.lengthMesgs, messages?.sessionMesgs?.[0]);

    expect(swim?.lengths).toEqual([
      {
        startSec: 0,
        durationSec: 50,
        distanceM: 50,
        active: true,
        strokes: 30,
        stroke: 'freestyle',
      },
      {
        startSec: 50,
        durationSec: 54,
        distanceM: 50,
        active: true,
        strokes: 32,
        stroke: 'freestyle',
      },
      { startSec: 104, durationSec: 30, distanceM: 0, active: false, strokes: null, stroke: null },
      {
        startSec: 134,
        durationSec: 60,
        distanceM: 50,
        active: true,
        strokes: 34,
        stroke: 'backstroke',
      },
    ]);
    // Two sets split by the rest; swolf = seconds + strokes, averaged: (80 + 86 + 94) / 3.
    expect(swim?.sets).toBe(2);
    expect(swim?.swolf).toBe(87);
  });

  it("leaves the watch's misfires out of the sets and the swolf, never out of the lengths", () => {
    const length = (durationSec: number, strokes: number | null, active = true) => ({
      totalTimerTime: durationSec,
      totalStrokes: strokes ?? undefined,
      swimStroke: active ? 'freestyle' : undefined,
      lengthType: active ? 'active' : 'idle',
    });
    const swim = readSwimLengths(
      [length(1.4, 0), length(3, null, false), length(50, 20), length(12, 6), length(48, 20)],
      { poolLength: 50 },
    );
    expect(swim?.lengths).toHaveLength(5);
    // The 1.4 s « set » off the wall is noise; the 12 s length is a mis-cut, out of the swolf.
    expect(swim?.sets).toBe(1);
    expect(swim?.swolf).toBe(69);
  });

  it('reads nothing without lengths or a pool length (open water, another sport)', () => {
    expect(readSwimLengths(undefined, { poolLength: 25 })).toBeNull();
    expect(readSwimLengths([{ totalTimerTime: 30, lengthType: 'active' }], {})).toBeNull();
  });
});
