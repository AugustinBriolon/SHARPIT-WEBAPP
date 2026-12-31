import { beforeEach, describe, expect, it, vi } from 'vitest';

type Row = Record<string, unknown> & { id: string; date: Date };

/** A table two requests write at once, and Postgres's advisory lock: held from its query to the end of the transaction. */
const db = vi.hoisted(() => {
  const rows: Row[] = [];
  const held = new Map<string, Promise<void>>();
  const pause = () => new Promise((resolve) => setTimeout(resolve, 5));
  const activity = {
    findFirst: vi.fn(async () => null),
    findMany: vi.fn(async () => {
      const seen = [...rows];
      await pause();
      return seen;
    }),
    create: vi.fn(async ({ data }: { data: Omit<Row, 'id'> }) => {
      await pause();
      const row = { id: `row-${rows.length + 1}`, ...data } as Row;
      rows.push(row);
      return row;
    }),
  };
  const $transaction = async <T>(run: (tx: unknown) => Promise<T>) => {
    let release = () => {};
    const $executeRaw = async (_: TemplateStringsArray, key: string) => {
      while (held.has(key)) {
        await held.get(key);
      }
      held.set(
        key,
        new Promise((resolve) => {
          release = () => {
            held.delete(key);
            resolve();
          };
        }),
      );
    };
    try {
      return await run({ activity, $executeRaw });
    } finally {
      release();
    }
  };
  return { rows, activity, $transaction };
});
vi.mock('@sharpit/db/client', () => ({ prisma: db }));

const { matchOrCreateActivity } = await import('./activity-dedup');

function bring(source: string, startsAt: string, athleteId = 'athlete-1') {
  const session = { type: 'RUN' as const, date: new Date(startsAt), duration: 2_400 };
  return matchOrCreateActivity(athleteId, session, (tx) =>
    tx.activity.create({
      data: { ...session, athleteId, source, garminId: null, stravaId: null, appleHealthId: null },
    }),
  );
}

describe('matchOrCreateActivity', () => {
  beforeEach(() => {
    db.rows.length = 0;
  });

  it('makes one activity of a session two sources bring at the same moment', async () => {
    const outcomes = await Promise.all([
      bring('apple-health', '2026-12-31T07:15:00.000Z'),
      bring('garmin', '2026-12-31T07:15:20.000Z'),
      bring('strava', '2026-12-31T07:15:10.000Z'),
    ]);

    expect(db.rows).toHaveLength(1);
    expect(outcomes.filter((outcome) => 'created' in outcome)).toHaveLength(1);
    expect(outcomes.filter((outcome) => 'match' in outcome)).toHaveLength(2);
  });

  it('keeps two sessions of one day apart', async () => {
    await Promise.all([
      bring('garmin', '2026-12-31T07:15:00.000Z'),
      bring('apple-health', '2026-12-31T18:30:00.000Z'),
    ]);

    expect(db.rows).toHaveLength(2);
  });

  it('lets go of the lock when a write fails', async () => {
    db.activity.create.mockRejectedValueOnce(new Error('refused'));
    await expect(bring('garmin', '2026-12-31T07:15:00.000Z')).rejects.toThrow('refused');

    await bring('garmin', '2026-12-31T07:15:00.000Z');
    expect(db.rows).toHaveLength(1);
  });
});
