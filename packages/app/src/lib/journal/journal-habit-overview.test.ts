import { describe, expect, it } from 'vitest';
import {
  buildJournalHabitFindings,
  type JournalAnalysisDay,
  type RecordedFactor,
} from './journal-habit-analysis';
import { buildJournalHabitOverview } from './journal-habit-overview';

const dayId = (index: number) => new Date(Date.UTC(2026, 8, 1 + index)).toISOString().slice(0, 10);

/** Ninety days; a habit's answer and the morning after it are given by functions of the day. */
function journal(
  factors: Record<string, (index: number) => RecordedFactor | null>,
  recovery: (index: number) => number,
): JournalAnalysisDay[] {
  return Array.from({ length: 90 }, (_, index) => ({
    trainingDayId: dayId(index),
    factors: Object.fromEntries(Object.entries(factors).map(([id, at]) => [id, at(index)])),
    sleepMinutes: 440 + ((index * 7) % 5),
    recoveryScore: recovery(index),
    bodyBattery: null,
  }));
}

const every = (step: number) => (index: number) =>
  index % step === 0 ? ('yes' as const) : ('no' as const);

function read(days: JournalAnalysisDay[]) {
  return buildJournalHabitOverview(days, {}, buildJournalHabitFindings(days));
}

describe('buildJournalHabitOverview', () => {
  const noise = (index: number) => 65 + ((index * 13) % 7) - 3;

  it('says what changes nothing and what cannot be compared', () => {
    const overview = read(
      journal(
        {
          mobility: every(3),
          alcohol: (index) => (index === 10 || index === 40 ? 'yes' : 'no'),
          pain: () => 'no',
          yoga: (index) => (index === 3 ? 'yes' : null),
        },
        noise,
      ),
    );
    expect(overview.compared).toBe(1);
    expect(overview.flat).toEqual(['mobility']);
    // Never in pain, and a yoga answered once: nothing to say of either.
    expect(overview.uncompared).toEqual([{ factorId: 'alcohol', nYes: 2, nNo: 88 }]);
    expect(overview.contrasts).toEqual([]);
  });

  it('marks what is sure, and then looks for no lead', () => {
    const overview = read(
      journal({ alcohol: every(4) }, (index) => noise(index) - (index % 4 === 1 ? 18 : 0)),
    );
    const [alcohol] = overview.contrasts;
    expect(alcohol).toMatchObject({ factorId: 'alcohol', outcome: 'recoveryScore', isSure: true });
    expect(alcohol!.medianYes).toBeLessThan(alcohol!.medianNo - 10);
    expect(overview.contrasts.some((contrast) => contrast.isLead)).toBe(false);
  });

  it('lets one habit speak for those taken with it', () => {
    const overview = read(
      journal(
        { magnesium: every(4), zinc: every(4) },
        (index) => noise(index) + (index % 4 === 1 ? 18 : 0),
      ),
    );
    expect(overview.compared).toBe(2);
    const recovery = overview.contrasts.filter((contrast) => contrast.outcome === 'recoveryScore');
    expect(recovery).toHaveLength(1);
    expect([recovery[0]!.factorId, ...recovery[0]!.companionFactorIds].sort()).toEqual([
      'magnesium',
      'zinc',
    ]);
    expect(overview.flat).toEqual([]);
  });
});
