/**
 * The expert-coach audit on every replay week and on drawn athletes (ADR-205): pass rate per check.
 *
 *   yarn api bench:plan:coach --corpus corpus.json --drawn 2000
 */
import { readFileSync } from 'node:fs';
import { parseArgs } from 'node:util';
import { addDays, format } from 'date-fns';
import type { GateProposal } from '@sharpit/app/lib/plan-gate/types';
import { evaluatePlan } from '@sharpit/server/lib/plan-gate/evaluate-plan';
import { auditWeeks } from '@sharpit/server/lib/coach/plan/week-engine/coach-audit';
import {
  buildWeek,
  type WeekEngineInput,
} from '@sharpit/server/lib/coach/plan/week-engine/week-engine';
import { drawWeek } from '@sharpit/server/lib/coach/plan/week-engine/week-engine.properties.fixtures';
import { benchWeeks } from './bench-weeks';

const { values: args } = parseArgs({
  options: { corpus: { type: 'string' }, drawn: { type: 'string', default: '2000' } },
});

function audited(id: string, input: WeekEngineInput) {
  const week = buildWeek(input);
  const proposals: GateProposal[] = week.sessions.map((s) => ({
    sessionId: null,
    action: 'ADD',
    date: format(addDays(input.start, s.dayOffset), 'yyyy-MM-dd'),
    startTime: s.startTime,
    type: s.type,
    intensity: s.intensity,
    durationMin: s.durationMin,
    load: s.load,
    title: s.title,
    rationale: s.rationale,
    strengthPrescription: s.strengthPrescription ?? null,
    endurancePrescription: s.endurancePrescription ?? null,
  }));
  const gate = evaluatePlan(
    { ...input.gate, planWindow: { start: input.start, days: input.days } },
    proposals,
  );
  return { id, input, week, gate };
}

const replay = args.corpus
  ? benchWeeks(JSON.parse(readFileSync(args.corpus, 'utf8'))).map((w) => audited(w.id, w.input))
  : [];
const drawn = Array.from({ length: Number(args.drawn) }, (_, i) =>
  audited(`seed-${i + 1}`, drawWeek(i + 1).input),
);

const table = (title: string, weeks: typeof replay) => {
  const scores = auditWeeks(weeks);
  console.log(`\n${title} (${weeks.length} weeks)\n`);
  console.log('| Check | Pass | Fail | Rate |');
  console.log('| --- | --- | --- | --- |');
  for (const s of scores) {
    const applied = s.pass + s.fail;
    console.log(
      `| ${s.id} | ${s.pass} | ${s.fail} | ${applied ? ((s.pass / applied) * 100).toFixed(1) + ' %' : 'n/a'} |`,
    );
  }
  const applied = scores.reduce((sum, s) => sum + s.pass + s.fail, 0);
  const passed = scores.reduce((sum, s) => sum + s.pass, 0);
  console.log(
    `| **all** | ${passed} | ${applied - passed} | ${((passed / applied) * 100).toFixed(1)} % |`,
  );
  if (process.env.AUDIT_FAILING) {
    for (const s of scores.filter((x) => x.fail)) {
      console.log(`${s.id}: ${s.failing.slice(0, 12).join(', ')}`);
    }
  }
};
if (replay.length) {
  table('Replay weeks', replay);
}
table('Drawn athletes', drawn);
