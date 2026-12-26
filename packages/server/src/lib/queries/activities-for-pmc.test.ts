import { expect, it, vi } from 'vitest';

const findMany = vi.hoisted(() => vi.fn().mockResolvedValue([]));
vi.mock('@sharpit/db/client', () => ({ prisma: { activity: { findMany } } }));

const { getActivitiesForPmc } = await import('./index');

it('leaves breathing and meditation out, and keeps the sessions without a named sport', async () => {
  await getActivitiesForPmc('athlete');
  expect(findMany.mock.calls[0][0].where).toMatchObject({
    athleteId: 'athlete',
    OR: [{ sport: null }, { sport: { notIn: ['breathwork', 'meditation'] } }],
  });
});
