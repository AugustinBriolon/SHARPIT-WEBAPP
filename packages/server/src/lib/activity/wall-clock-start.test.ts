import { beforeEach, describe, expect, it, vi } from 'vitest';

const athleteTimeZone = vi.hoisted(() => vi.fn());
vi.mock('@sharpit/server/lib/athlete-time-zone', () => ({ athleteTimeZone }));

import { withWallClockStart } from './wall-clock-start';

describe('withWallClockStart', () => {
  beforeEach(() => athleteTimeZone.mockResolvedValue('Europe/Paris'));

  it.each([
    ['an instant in winter', '2026-12-31T16:52:03.539Z', '2026-12-31T17:52:03.539Z'],
    ['an instant in summer', '2026-07-07T07:00:00Z', '2026-07-07T09:00:00.000Z'],
    ['an instant on the next local day', '2026-12-31T23:30:00Z', '2027-01-01T00:30:00.000Z'],
    ['a start with its own offset', '2026-12-31T17:52:03.539-05:00', '2026-12-31T17:52:03.539Z'],
  ])('reads %s on the wall', async (_, sent, stored) => {
    expect(await withWallClockStart('a', { title: 'Renfo', date: sent })).toEqual({
      title: 'Renfo',
      date: stored,
    });
  });

  it.each([[{ title: 'Renfo' }], [{ date: '2026-12-31' }], [{ date: 'Tuesday' }], [null]])(
    'leaves %j as it came',
    async (body) => {
      expect(await withWallClockStart('a', body)).toBe(body);
    },
  );
});
