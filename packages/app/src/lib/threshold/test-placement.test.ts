import { describe, expect, it } from 'vitest';
import {
  byUse,
  placeThresholdTest,
  reasonFor,
  type PlacementInput,
  type PlacementSession,
} from './test-placement';

const session = (over: Partial<PlacementSession>): PlacementSession => ({
  id: 's1',
  date: '2027-01-07',
  type: 'BIKE',
  title: 'Seuil',
  intensity: 'THRESHOLD',
  durationMin: 60,
  done: false,
  fixed: false,
  isTest: false,
  ...over,
});

const input = (over: Partial<PlacementInput> = {}): PlacementInput => ({
  today: '2027-01-04',
  owed: [{ sport: 'BIKE', reason: 'estimated' }],
  sessions: [session({})],
  races: [],
  weeks: [
    { start: '2027-01-04', phase: 'BASE', isDeload: false },
    { start: '2027-01-11', phase: 'BASE', isDeload: false },
    { start: '2027-01-18', phase: 'BASE', isDeload: false },
  ],
  recentOutings: { BIKE: 6, RUN: 6, SWIM: 6 },
  painful: new Set(),
  isClosed: () => false,
  ...over,
});

describe('placeThresholdTest', () => {
  it('takes the place of a hard session of the sport', () => {
    expect(placeThresholdTest(input())).toEqual({
      sport: 'BIKE',
      reason: 'estimated',
      date: '2027-01-07',
      replaces: { sessionId: 's1', title: 'Seuil' },
    });
  });

  it('never adds a session: with nothing hard in the sport, it proposes nothing', () => {
    expect(
      placeThresholdTest(input({ sessions: [session({ intensity: 'ENDURANCE' })] })),
    ).toBeNull();
  });

  it.each([
    ['done', { done: true }],
    ['in a brick or on the watch', { fixed: true }],
    ['today', { date: '2027-01-04' }],
    ['past the horizon', { date: '2027-01-19' }],
    ['another sport', { type: 'RUN' }],
  ])('leaves a session alone when it is %s', (_, over) => {
    expect(placeThresholdTest(input({ sessions: [session(over)] }))).toBeNull();
  });

  it('wants fresh legs: not the day after a hard or a long session, nor beside another', () => {
    const beside = (over: Partial<PlacementSession>) =>
      placeThresholdTest(input({ sessions: [session({}), session({ id: 's2', ...over })] }));
    expect(beside({ date: '2027-01-06', type: 'RUN' })).toBeNull();
    expect(
      beside({ date: '2027-01-06', type: 'RUN', intensity: 'ENDURANCE', durationMin: 120 }),
    ).toBeNull();
    expect(beside({ type: 'STRENGTH', intensity: null })).toBeNull();
    expect(
      beside({ date: '2027-01-06', type: 'RUN', intensity: 'ENDURANCE', durationMin: 45 }),
    ).not.toBeNull();
  });

  it('keeps away from a race, before and after', () => {
    expect(placeThresholdTest(input({ races: ['2027-01-20'] }))).toBeNull();
    expect(placeThresholdTest(input({ races: ['2027-01-02'] }))).toBeNull();
    expect(placeThresholdTest(input({ races: ['2027-03-20'] }))).not.toBeNull();
  });

  it('stays out of the taper', () => {
    expect(
      placeThresholdTest(
        input({ weeks: [{ start: '2027-01-04', phase: 'TAPER', isDeload: false }] }),
      ),
    ).toBeNull();
  });

  it('respects a pain, a closed day and a sport hardly trained', () => {
    expect(placeThresholdTest(input({ painful: new Set(['BIKE'] as const) }))).toBeNull();
    expect(placeThresholdTest(input({ isClosed: () => true }))).toBeNull();
    expect(placeThresholdTest(input({ recentOutings: { BIKE: 3 } }))).toBeNull();
  });

  it('keeps a week between two tests', () => {
    const test = session({ id: 't', date: '2027-01-12', type: 'RUN', isTest: true, fixed: true });
    expect(placeThresholdTest(input({ sessions: [session({}), test] }))).toBeNull();
  });

  it('prefers the light week or the one after, then the nearest day', () => {
    const sessions = [session({}), session({ id: 's2', date: '2027-01-13' })];
    expect(placeThresholdTest(input({ sessions }))?.replaces.sessionId).toBe('s1');
    const weeks = [
      { start: '2027-01-04', phase: 'BASE', isDeload: false },
      { start: '2027-01-11', phase: 'BASE', isDeload: true },
    ];
    expect(placeThresholdTest(input({ sessions, weeks }))?.replaces.sessionId).toBe('s2');
  });

  it('goes to the next sport owed one when the first has no good day', () => {
    const placed = placeThresholdTest(
      input({
        owed: [
          { sport: 'SWIM', reason: 'missing' },
          { sport: 'BIKE', reason: 'stale' },
        ],
      }),
    );
    expect(placed?.sport).toBe('BIKE');
  });
});

it('starts with what is not known at all', () => {
  const owed = [
    { sport: 'BIKE', reason: reasonFor({ hasValue: true, source: 'test' }) },
    { sport: 'RUN', reason: reasonFor({ hasValue: true, source: 'estimated' }) },
    { sport: 'SWIM', reason: reasonFor({ hasValue: false, source: null }) },
  ];
  expect(byUse(owed).map((entry) => entry.sport)).toEqual(['SWIM', 'RUN', 'BIKE']);
});
