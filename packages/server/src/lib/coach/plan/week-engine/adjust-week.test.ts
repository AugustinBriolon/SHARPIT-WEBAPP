import { addDays, format } from 'date-fns';
import { describe, expect, it } from 'vitest';
import { adjustWeek, type PlannedForAdjustment } from './adjust-week';
import { buildWeek, type WeekEngineInput } from './week-engine';
import { drawWeek } from './week-engine.properties.fixtures';

const ATHLETES = 2_000;

/** The week the engine writes, stored as the plan in place. */
function planted(input: WeekEngineInput): {
  input: WeekEngineInput;
  planned: PlannedForAdjustment[];
} {
  const sessions = buildWeek(input).sessions.filter((session) => !session.brick);
  const planned = sessions.map((session, index) => ({
    id: `planned-${index}`,
    date: format(addDays(input.start, session.dayOffset), 'yyyy-MM-dd'),
    type: session.type,
    intensity: session.intensity,
    durationMin: session.durationMin,
    brick: false,
  }));
  return {
    planned,
    input: {
      ...input,
      gate: {
        ...input.gate,
        existingSessions: [
          ...input.gate.existingSessions,
          ...planned.map((session, index) => ({
            id: session.id,
            date: new Date(`${session.date}T12:00:00`),
            type: session.type as never,
            intensity: session.intensity as never,
            completed: false,
            load: sessions[index].load,
            durationMin: session.durationMin,
          })),
        ],
      },
    },
  };
}

describe('adjustWeek', () => {
  it('changes nothing in a plan the engine would write the same today', () => {
    for (let seed = 1; seed <= ATHLETES; seed += 1) {
      const { input, planned } = planted(drawWeek(seed).input);
      const { changes } = adjustWeek(input, planned);
      expect(changes, `seed ${seed}`).toEqual([]);
    }
  });

  it('turns any plan in place into the week the engine writes, one change per session at most', () => {
    for (let seed = 1; seed <= ATHLETES; seed += 1) {
      const { input, planned } = planted(drawWeek(seed).input);
      // The plan as it drifted: one session gone, the others an hour long and easy.
      const drifted = planned
        .slice(1)
        .map((session) => ({ ...session, intensity: 'ENDURANCE', durationMin: 60 }));
      const gate = {
        ...input.gate,
        existingSessions: input.gate.existingSessions.filter((s) => s.id !== planned[0]?.id),
      };
      const { changes } = adjustWeek({ ...input, gate }, drifted);
      const ids = changes.flatMap((change) => (change.sessionId ? [change.sessionId] : []));
      expect(new Set(ids).size, `seed ${seed}`).toBe(ids.length);
      const result = new Map(drifted.map((s) => [s.id, `${s.date} ${s.type}`]));
      const added: string[] = [];
      for (const change of changes) {
        if (change.action === 'REMOVE') {
          result.delete(change.sessionId!);
        } else if (change.action === 'ADD') {
          added.push(`${change.date} ${change.type}`);
        } else if (change.date) {
          result.set(change.sessionId!, `${change.date} ${change.type}`);
        }
      }
      const expected = planned.map((s) => `${s.date} ${s.type}`).sort();
      expect([...result.values(), ...added].sort(), `seed ${seed}`).toEqual(expected);
    }
  });

  it('never rewrites a brick leg', () => {
    const { input, planned } = planted(drawWeek(7).input);
    const withBrick = planned.map((session, index) => ({ ...session, brick: index === 0 }));
    const { changes } = adjustWeek(input, withBrick);
    expect(changes.some((change) => change.sessionId === withBrick[0]?.id)).toBe(false);
  });

  it('says so when the plan still holds', () => {
    const { input, planned } = planted(drawWeek(3).input);
    expect(adjustWeek(input, planned).summary).toMatch(/tient toujours|still holds/u);
  });
});

describe('adjustWeek after a week built from another start', () => {
  it('leaves an easy or strength session on its day when only the day differs', () => {
    let moves = 0;
    let kept = 0;
    for (let seed = 1; seed <= 500; seed += 1) {
      const { input, planned } = planted(drawWeek(seed).input);
      // The same week, every easy session one day later: what another start can give.
      const shifted = planned.map((s) =>
        s.intensity === 'ENDURANCE' || s.intensity === 'RECOVERY' || s.type === 'STRENGTH'
          ? { ...s, date: format(addDays(new Date(`${s.date}T12:00:00`), 1), 'yyyy-MM-dd') }
          : s,
      );
      const { changes } = adjustWeek(input, shifted);
      moves += changes.filter((c) => c.action === 'MODIFY' && c.date).length;
      kept += shifted.length;
    }
    // Measured: 80 % moved before the rule, 26 % after (a day taken or refused by the Gate).
    expect(moves / kept).toBeLessThan(0.3);
  });
});
