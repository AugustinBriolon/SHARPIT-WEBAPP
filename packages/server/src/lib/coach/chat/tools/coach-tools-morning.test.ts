import { beforeEach, describe, expect, it, vi } from 'vitest';
import { getMorningRecalibrationPresentation } from '@sharpit/server/lib/morning-recalibration/service';
import { buildMorningCoachTools } from './coach-tools-morning';

vi.mock('@sharpit/server/lib/morning-recalibration/service', () => ({
  getMorningRecalibrationPresentation: vi.fn(),
}));

const set = (durationMin: number) =>
  buildMorningCoachTools('athlete-1').setMorningLength.execute!({ durationMin }, {
    toolCallId: 'call-1',
    messages: [],
  } as never);

describe('setMorningLength', () => {
  beforeEach(() => {
    vi.mocked(getMorningRecalibrationPresentation).mockResolvedValue({
      fromDurationMin: 40,
      lengths: [{ durationMin: 25 }, { durationMin: 30 }, { durationMin: 35 }],
    } as never);
  });

  it('settles on a length the card can show, the plan’s own included', async () => {
    expect(await set(33)).toEqual({ ok: true, durationMin: 35 });
    expect(await set(5)).toEqual({ ok: true, durationMin: 25 });
    expect(await set(90)).toEqual({ ok: true, durationMin: 40 });
  });

  it('says so when there is nothing to set', async () => {
    vi.mocked(getMorningRecalibrationPresentation).mockResolvedValue(null);
    expect(await set(30)).toMatchObject({ ok: false });
  });
});
