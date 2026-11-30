import { describe, expect, it, vi } from 'vitest';
import { hrZoneMethodChange } from '@sharpit/server/lib/threshold/hr-zone-method';

vi.mock('@sharpit/db/client', () => ({ prisma: {} }));

const LTHR_ALWAYS = {
  hrZoneMethod: 'LTHR' as const,
  hrZoneMethodSince: null,
  hrZoneMethodBefore: null,
};
const TODAY = '2026-11-30';

describe('hrZoneMethodChange', () => {
  it('rewrites the whole history and recomputes every session', () => {
    expect(hrZoneMethodChange(LTHR_ALWAYS, 'MAX_HR', 'history', TODAY)).toEqual({
      patch: { hrZoneMethod: 'MAX_HR', hrZoneMethodSince: null, hrZoneMethodBefore: null },
      invalidateFrom: null,
    });
  });

  it('keeps the old method before today and recomputes from today', () => {
    expect(hrZoneMethodChange(LTHR_ALWAYS, 'HR_RESERVE', 'fromToday', TODAY)).toEqual({
      patch: {
        hrZoneMethod: 'HR_RESERVE',
        hrZoneMethodSince: TODAY,
        hrZoneMethodBefore: 'LTHR',
      },
      invalidateFrom: TODAY,
    });
  });

  it('keeps the earlier method when switching twice the same day', () => {
    const switchedToday = {
      hrZoneMethod: 'MAX_HR' as const,
      hrZoneMethodSince: TODAY,
      hrZoneMethodBefore: 'LTHR' as const,
    };
    expect(hrZoneMethodChange(switchedToday, 'HR_RESERVE', 'fromToday', TODAY)?.patch).toEqual({
      hrZoneMethod: 'HR_RESERVE',
      hrZoneMethodSince: TODAY,
      hrZoneMethodBefore: 'LTHR',
    });
  });

  it('remembers only the last switch', () => {
    const switchedEarlier = {
      hrZoneMethod: 'MAX_HR' as const,
      hrZoneMethodSince: '2026-10-01',
      hrZoneMethodBefore: 'LTHR' as const,
    };
    expect(
      hrZoneMethodChange(switchedEarlier, 'HR_RESERVE', 'fromToday', TODAY)?.patch
        .hrZoneMethodBefore,
    ).toBe('MAX_HR');
  });

  it('changes nothing when the method stays, unless history is asked to follow it', () => {
    expect(hrZoneMethodChange(LTHR_ALWAYS, 'LTHR', 'history', TODAY)).toBeNull();
    expect(hrZoneMethodChange(LTHR_ALWAYS, 'LTHR', 'fromToday', TODAY)).toBeNull();
    const switched = {
      ...LTHR_ALWAYS,
      hrZoneMethodSince: '2026-10-01',
      hrZoneMethodBefore: 'MAX_HR' as const,
    };
    expect(hrZoneMethodChange(switched, 'LTHR', 'history', TODAY)?.invalidateFrom).toBeNull();
  });
});
