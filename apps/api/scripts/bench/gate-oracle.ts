/**
 * Output oracle for the engine and the Gate (ADR-203): every replay week's engine output and the
 * Gate's verdict on it and on the model's recorded week, written as JSON. Two runs on two versions
 * of the code must be byte-identical for a change that claims to change nothing.
 *
 *   yarn api bench:plan:oracle --corpus corpus.json --out before.json
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { parseArgs } from 'node:util';
import { addDays } from 'date-fns';
import type { GateProposal } from '@sharpit/app/lib/plan-gate/types';
import { evaluatePlan } from '@sharpit/server/lib/plan-gate/evaluate-plan';
import { buildWeek } from '@sharpit/server/lib/coach/plan/week-engine/week-engine';
import { benchWeeks, day } from './bench-weeks';

const { values: args } = parseArgs({
  options: { corpus: { type: 'string' }, out: { type: 'string' } },
});
const weeks = benchWeeks(JSON.parse(readFileSync(args.corpus!, 'utf8')));
const proposal = (
  p: Omit<GateProposal, 'sessionId' | 'action' | 'rationale'> & { rationale?: string | null },
) => ({ sessionId: null, action: 'ADD', rationale: null, ...p }) as GateProposal;

const out = weeks.map((week) => {
  const context = { ...week.input.gate, planWindow: { start: week.input.start, days: 7 } };
  const built = buildWeek(week.input);
  const engine = built.sessions.map((s) =>
    proposal({
      date: day(addDays(week.input.start, s.dayOffset)),
      startTime: s.startTime,
      type: s.type,
      intensity: s.intensity,
      durationMin: s.durationMin,
      load: s.load,
      title: s.title,
      rationale: s.rationale,
      strengthPrescription: s.strengthPrescription ?? null,
      endurancePrescription: s.endurancePrescription ?? null,
    }),
  );
  const model = (week.recorded?.s ?? []).map(([date, type, intensity, durationMin, load]) =>
    proposal({ date, startTime: null, type, intensity, durationMin, load, title: null }),
  );
  return {
    id: week.id,
    week: built,
    engineGate: evaluatePlan(context, engine),
    modelGate: evaluatePlan(context, model),
  };
});
writeFileSync(args.out!, JSON.stringify(out));
console.log(`${out.length} weeks written`);
