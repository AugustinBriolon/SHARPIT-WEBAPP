import { beforeEach, describe, expect, it, vi } from 'vitest';

const create = vi.fn();
const findFirst = vi.fn();
vi.mock('@sharpit/db/client', () => ({ prisma: { productEvent: { create, findFirst } } }));

const { clientProductEventSchema, recordClientProductEvent, recordProductEvent } =
  await import('./product-events');

beforeEach(() => {
  create.mockReset().mockResolvedValue({});
  findFirst.mockReset();
});

describe('clientProductEventSchema', () => {
  it('lets the app report only what the phone alone sees', () => {
    expect(clientProductEventSchema.safeParse({ name: 'paywall_viewed' }).success).toBe(true);
    expect(clientProductEventSchema.safeParse({ name: 'note_suggestion_shown' }).success).toBe(
      true,
    );
    expect(clientProductEventSchema.safeParse({ name: 'note_suggestion_accepted' }).success).toBe(
      true,
    );
    expect(clientProductEventSchema.safeParse({ name: 'subscription_started' }).success).toBe(
      false,
    );
  });

  it('refuses nested or long details', () => {
    const nested = { name: 'paywall_viewed', props: { where: { deep: 1 } } };
    const long = { name: 'paywall_viewed', props: { where: 'x'.repeat(81) } };
    expect(clientProductEventSchema.safeParse(nested).success).toBe(false);
    expect(clientProductEventSchema.safeParse(long).success).toBe(false);
  });
});

describe('recordClientProductEvent', () => {
  it('keeps one app_opened per athlete and day', async () => {
    findFirst.mockResolvedValueOnce({ id: 'e1' });
    await recordClientProductEvent('a1', { name: 'app_opened' });
    expect(create).not.toHaveBeenCalled();

    findFirst.mockResolvedValueOnce(null);
    await recordClientProductEvent('a1', { name: 'app_opened' });
    expect(create).toHaveBeenCalledTimes(1);
  });

  it('records every paywall view', async () => {
    await recordClientProductEvent('a1', { name: 'paywall_viewed', props: { placement: 'plan' } });
    expect(findFirst).not.toHaveBeenCalled();
    expect(create).toHaveBeenCalledWith({
      data: { athleteId: 'a1', name: 'paywall_viewed', props: { placement: 'plan' } },
    });
  });
});

describe('recordProductEvent', () => {
  it('never throws: a measurement must not break what it measures', async () => {
    create.mockRejectedValueOnce(new Error('db down'));
    await expect(recordProductEvent('a1', 'signed_up')).resolves.toBeUndefined();
  });
});
