import { beforeEach, describe, expect, it, vi } from 'vitest';

const service = vi.hoisted(() => ({
  changeEvening: vi.fn(),
  eveningOn: (week: { evenings: { dayId: string }[] }, day: string) =>
    week.evenings.find(({ dayId }) => dayId === day) ?? null,
}));
vi.mock('@sharpit/server/lib/evening-stretch/service', () => service);

const { buildEveningCoachTools } = await import('./coach-tools-evening');

const run = (input: object) =>
  buildEveningCoachTools('a1').setEveningStretch.execute!(input as never, {} as never);

describe('setEveningStretch', () => {
  beforeEach(() => vi.clearAllMocks());

  it('puts the evening asked for, on an hour and a length the app knows', async () => {
    const evening = { dayId: '2027-01-05' };
    service.changeEvening.mockResolvedValue({ evenings: [evening] });
    const said = { action: 'set', date: '2027-01-05', focus: 'back', minutes: 10, time: '18:00' };
    expect(await run(said)).toEqual({ ok: true, evening });
    expect(service.changeEvening).toHaveBeenCalledWith('a1', '2027-01-05', {
      status: 'PLANNED',
      focus: 'back',
      minutes: 8,
      startMin: 19 * 60,
    });
  });

  it('takes one away, and says when a day is gone', async () => {
    service.changeEvening.mockResolvedValue({ evenings: [] });
    expect(await run({ action: 'remove', date: '2027-01-05' })).toMatchObject({ removed: true });
    expect(await run({ action: 'set', date: '2026-01-05' })).toMatchObject({ ok: false });
  });
});
