import { beforeEach, describe, expect, it, vi } from 'vitest';

const db = vi.hoisted(() => ({
  healthGround: { findMany: vi.fn(), deleteMany: vi.fn(), createMany: vi.fn() },
  $transaction: vi.fn().mockResolvedValue([]),
}));
vi.mock('@sharpit/db/client', () => ({ prisma: db }));

const { replaceHealthGrounds } = await import('./health-grounds');
const SAVED = new Date('2026-12-01T00:00:00.000Z');
const heart = { key: 'cardiovascular', stage: 'cleared', details: null } as const;
const asthma = { key: 'asthma', stage: 'controlled', details: null } as const;

describe('replaceHealthGrounds', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    db.healthGround.findMany.mockResolvedValue([{ ...heart, id: 'h', createdAt: SAVED }]);
  });

  const written = () => db.healthGround.createMany.mock.calls[0][0].data;

  it('keeps the date of a condition left as it was when another is added', async () => {
    await replaceHealthGrounds('me', { grounds: [heart, asthma] });
    expect(written()).toEqual([
      { athleteId: 'me', ...heart, createdAt: SAVED },
      { athleteId: 'me', ...asthma },
    ]);
  });

  it('starts again from a condition answered for again', async () => {
    await replaceHealthGrounds('me', { grounds: [{ ...heart, renewed: true }] });
    expect(written()).toEqual([{ athleteId: 'me', ...heart }]);
  });
});
