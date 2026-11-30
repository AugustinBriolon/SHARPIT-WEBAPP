import { describe, expect, it } from 'vitest';
import { checkInInputSchema, isCheckInDue, isoWeekday } from './check-ins';

const base = { moment: 'MORNING', weekdays: [] as number[], active: true, lastRunDay: null };

describe('isCheckInDue', () => {
  it('runs a morning check-in at the morning sync, once a day', () => {
    // 2026-12-04 is a Friday; 07:30 and 13:00 are the two syncs on a Paris clock.
    expect(isCheckInDue(base, { dayId: '2026-12-04', minute: 7 * 60 + 30 })).toBe(true);
    expect(isCheckInDue(base, { dayId: '2026-12-04', minute: 13 * 60 })).toBe(false);
    expect(
      isCheckInDue({ ...base, lastRunDay: '2026-12-04' }, { dayId: '2026-12-04', minute: 450 }),
    ).toBe(false);
  });

  it('runs a midday check-in at the midday sync', () => {
    const midday = { ...base, moment: 'MIDDAY' };
    expect(isCheckInDue(midday, { dayId: '2026-12-04', minute: 13 * 60 })).toBe(true);
    expect(isCheckInDue(midday, { dayId: '2026-12-04', minute: 7 * 60 + 30 })).toBe(false);
  });

  it('keeps to its days and stays quiet when paused', () => {
    const fridays = { ...base, weekdays: [5] };
    expect(isoWeekday('2026-12-04')).toBe(5);
    expect(isCheckInDue(fridays, { dayId: '2026-12-04', minute: 450 })).toBe(true);
    expect(isCheckInDue(fridays, { dayId: '2026-12-05', minute: 450 })).toBe(false);
    expect(isCheckInDue({ ...base, active: false }, { dayId: '2026-12-04', minute: 450 })).toBe(
      false,
    );
    expect(isoWeekday('2026-12-06')).toBe(7);
  });
});

describe('checkInInputSchema', () => {
  it('takes an instruction, a moment and days', () => {
    const parsed = checkInInputSchema.parse({
      instruction: 'Mes jambes pour samedi ?',
      moment: 'MORNING',
      weekdays: [5],
    });
    expect(parsed).toEqual({
      instruction: 'Mes jambes pour samedi ?',
      moment: 'MORNING',
      weekdays: [5],
      once: false,
    });
    expect(checkInInputSchema.safeParse({ instruction: 'ok', moment: 'EVENING' }).success).toBe(
      false,
    );
  });
});
