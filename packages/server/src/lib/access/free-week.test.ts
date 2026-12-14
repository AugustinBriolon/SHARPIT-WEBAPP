import { beforeEach, describe, expect, it, vi } from 'vitest';

const db = vi.hoisted(() => ({ findUnique: vi.fn(), updateMany: vi.fn() }));

vi.mock('@sharpit/db/client', () => ({
  prisma: { athleteProfile: { findUnique: db.findUnique, updateMany: db.updateMany } },
}));

import { claimFreeWeek, nextFreeWeekAt, releaseFreeWeek } from './free-week';

const now = new Date('2026-12-14T10:00:00Z');
const daysAgo = (days: number) => new Date(now.getTime() - days * 86_400_000);

describe('nextFreeWeekAt', () => {
  it('is open for an athlete who never used it', () => {
    expect(nextFreeWeekAt(null, now)).toBeNull();
  });

  it('opens thirty days after the last one', () => {
    expect(nextFreeWeekAt(daysAgo(10), now)).toEqual(new Date('2027-01-03T10:00:00Z'));
    expect(nextFreeWeekAt(daysAgo(30), now)).toBeNull();
  });
});

describe('claimFreeWeek', () => {
  beforeEach(() => {
    db.findUnique.mockReset();
    db.updateMany.mockReset();
  });

  it('takes an open week only while it is still open', async () => {
    db.findUnique.mockResolvedValue({ freeWeekUsedAt: null });
    db.updateMany.mockResolvedValue({ count: 1 });
    expect(await claimFreeWeek('a1', now)).toEqual({ ok: true, previous: null });
    expect(db.updateMany).toHaveBeenCalledWith({
      where: { id: 'a1', OR: [{ freeWeekUsedAt: null }, { freeWeekUsedAt: { lte: daysAgo(30) } }] },
      data: { freeWeekUsedAt: now },
    });
  });

  it('refuses a second week in the month and says when the next opens', async () => {
    db.findUnique.mockResolvedValue({ freeWeekUsedAt: daysAgo(10) });
    db.updateMany.mockResolvedValue({ count: 0 });
    expect(await claimFreeWeek('a1', now)).toEqual({
      ok: false,
      nextAt: new Date('2027-01-03T10:00:00Z'),
    });
  });

  it('refuses the request that lost the race for the same week', async () => {
    db.findUnique.mockResolvedValue({ freeWeekUsedAt: null });
    db.updateMany.mockResolvedValue({ count: 0 });
    expect((await claimFreeWeek('a1', now)).ok).toBe(false);
  });

  it('gives the week back as it was', async () => {
    db.updateMany.mockResolvedValue({ count: 1 });
    await releaseFreeWeek('a1', null);
    expect(db.updateMany).toHaveBeenCalledWith({
      where: { id: 'a1' },
      data: { freeWeekUsedAt: null },
    });
  });
});
