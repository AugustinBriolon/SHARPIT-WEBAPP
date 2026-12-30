import { describe, expect, it } from 'vitest';
import { generateMacroPlan, MAX_WEEKLY_RAMP } from './periodization';
import { raceDemandsFor } from './race-demands';
import { heldLoad, isOnTrack, rebaseSeason, type PastWeek } from './season-rebase';

const at = (day: string) => new Date(`${day}T00:00:00`);
const MONDAY = at('2026-12-28');
const step = {
  title: 'Lacanau',
  date: at('2027-04-25'),
  priority: 'B' as const,
  demands: raceDemandsFor('Triathlon L'),
};
const plan = generateMacroPlan({
  raceDate: at('2027-10-10'),
  startDate: at('2026-11-16'),
  baselineCtl: 34,
  stepRaces: [step],
  demands: raceDemandsFor('Triathlon XXL'),
});

/** Eight weeks before `MONDAY`, oldest first. */
function past(loads: number[], targets: (number | null)[] = loads.map(() => 300)): PastWeek[] {
  return loads.map((load, i) => ({
    weekStart: new Date(MONDAY.getTime() - (loads.length - i) * 7 * 86_400_000),
    load,
    targetLoad: targets[i] ?? null,
  }));
}

const rebase = (weeks: PastWeek[], ctl = 30) =>
  rebaseSeason({
    weeks: plan.weeks,
    from: MONDAY,
    past: weeks,
    ctl,
    baselineCtl: 34,
    demands: raceDemandsFor('Triathlon XXL'),
    stepRaces: [step],
  });

describe('the season read again from what was trained', () => {
  it('leaves a season on track as it was, a missed session a week included', () => {
    expect(rebase(past([240, 250, 260, 200, 270, 280, 290, 240]))).toBeNull();
    expect(isOnTrack(past([240, 240, 240, 240]))).toBe(true);
  });

  it('says nothing under two weeks to compare', () => {
    expect(isOnTrack(past([100, 100], [null, 300]))).toBeNull();
  });

  it('starts one step over the load held when the plan ran away', () => {
    const { weeks } = rebase(past([90, 110, 60, 80, 100, 218, 125, 200]))!;
    const [first] = weeks;
    const asked = plan.weeks.find((week) => week.weekStart.getTime() === MONDAY.getTime())!;
    expect(first.targetLoad).toBeLessThan(asked.targetLoad);
    expect(first.targetLoad).toBe(Math.round(200 * MAX_WEEKLY_RAMP));
  });

  it('keeps the phases, the weeks and the race where they were', () => {
    const { weeks } = rebase(past([90, 110, 60, 80, 100, 218, 125, 200]))!;
    const kept = plan.weeks.filter((week) => week.weekStart >= MONDAY);
    expect(weeks.map((week) => [week.weekIndex, week.phase])).toEqual(
      kept.map((week) => [week.weekIndex, week.phase]),
    );
  });

  it('never climbs past the cap once what was held is regained', () => {
    const { weeks } = rebase(past([200, 200, 200, 150, 200, 200, 200, 150]))!;
    // The step race's own week and the recovery after it are light by design.
    const byRace = (week: { weekStart: Date }) =>
      Math.abs(week.weekStart.getTime() - step.date.getTime()) < 8 * 86_400_000;
    const steady = weeks.filter((week) => !week.isDeload && !byRace(week));
    const growing = steady.filter((week) => ['BASE', 'BUILD', 'PEAK'].includes(week.phase));
    growing.slice(1).forEach((week, i) => {
      expect(week.targetLoad / growing[i].targetLoad).toBeLessThanOrEqual(MAX_WEEKLY_RAMP + 0.01);
    });
  });

  it('comes back from a trip lower, then regains faster than it builds', () => {
    // Asked nothing during the trip, the athlete is on track: coming back is read all the same.
    const weeks = past(
      [260, 270, 280, 210, 290, 295, 20, 15],
      [270, 280, 290, 210, 300, 300, 20, 20],
    );
    expect(heldLoad(weeks, 30).comingBack).toBe(true);
    const back = rebase(weeks)!.weeks;
    expect(back[0].targetLoad).toBeLessThan(290 * 0.75);
    expect(back[1].targetLoad / back[0].targetLoad).toBeGreaterThan(1.15);
    expect(back[1].targetLoad / back[0].targetLoad).toBeLessThanOrEqual(1.21);
  });

  it('does not pay back a missed week, and starts under the load held', () => {
    const missed = past([260, 270, 280, 285, 290, 295, 290, 10]);
    expect(heldLoad(missed, 30).comingBack).toBe(true);
    expect(rebase(missed)!.weeks[0].targetLoad).toBeLessThanOrEqual(Math.round(290 * 0.7));
  });

  it('reads a light week as light when the plan asked for it', () => {
    const asked = past([260, 270, 280, 285, 290, 295, 290, 120]);
    const light = asked.map((week, i) => (i === 7 ? { ...week, light: true } : week));
    const trip = asked.map((week, i) => (i === 7 ? { ...week, targetLoad: 125 } : week));
    expect(heldLoad(light, 30).comingBack).toBe(false);
    expect(heldLoad(trip, 30).comingBack).toBe(false);
  });

  it('places a light week after three loaded ones', () => {
    const { weeks } = rebase(past([90, 90, 90, 90, 60, 200, 200, 200]))!;
    expect(weeks.slice(0, 5).map((week) => week.isDeload)).toEqual([
      true,
      false,
      false,
      false,
      true,
    ]);
  });

  it('leaves the taper alone', () => {
    const taper = plan.weeks.find((week) => week.phase === 'TAPER')!;
    const rebased = rebaseSeason({
      weeks: plan.weeks,
      from: taper.weekStart,
      past: past([50, 50, 50, 50, 50, 50, 50, 50]),
      ctl: 10,
      baselineCtl: 34,
      demands: null,
      stepRaces: [],
    });
    expect(rebased).toBeNull();
  });

  it('climbs toward a B race’s own peak before the goal’s', () => {
    const without = generateMacroPlan({
      raceDate: at('2027-10-10'),
      startDate: at('2026-11-16'),
      baselineCtl: 34,
      stepRaces: [{ ...step, demands: null }],
      demands: raceDemandsFor('Triathlon XXL'),
    });
    const before = (weeks: typeof plan.weeks) =>
      Math.max(...weeks.filter((w) => w.weekStart < at('2027-04-12')).map((w) => w.targetLoad));
    expect(before(plan.weeks)).toBeGreaterThan(before(without.weeks) * 1.15);
    expect(Math.max(...plan.weeks.map((w) => w.targetLoad))).toBe(
      Math.max(...without.weeks.map((w) => w.targetLoad)),
    );
  });
});
