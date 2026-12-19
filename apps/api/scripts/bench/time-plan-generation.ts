/**
 * End-to-end time of a generated week through the server path (ADR-201): the athlete's context,
 * the engine, the Gate and the recorded decisions — everything `POST /coach/plan` does after the
 * request is admitted. Writes CoachingDecision rows: point it at a local or throwaway database.
 *
 *   DATABASE_URL=postgres://…local… yarn api bench:plan:time --athlete dev-athlete --runs 30
 */
import { performance } from 'node:perf_hooks';
import { parseArgs } from 'node:util';
import { addDays, startOfWeek } from 'date-fns';
import { generatePlan, prepareScheduledPlan } from '@sharpit/server/handlers/coach/plan/handler';
import { prisma } from '@sharpit/db/client';

const { values: args } = parseArgs({
  options: { athlete: { type: 'string' }, runs: { type: 'string', default: '30' } },
});
if (!args.athlete) {
  throw new Error('--athlete <id> is required');
}
async function main(): Promise<void> {
  const athleteId = args.athlete as string;
  const startDate = startOfWeek(addDays(new Date(), 7), { weekStartsOn: 1 });
  const durations: number[] = [];
  let sessions = 0;
  for (let run = 0; run < Number(args.runs); run += 1) {
    const began = performance.now();
    const prepared = await prepareScheduledPlan(athleteId, { startDate, days: 7 });
    const plan = await generatePlan(athleteId, prepared, { onPartial: () => {} });
    durations.push(performance.now() - began);
    sessions = plan.sessions.length;
  }
  const sorted = [...durations].sort((a, b) => a - b);
  const at = (q: number) => sorted[Math.min(sorted.length - 1, Math.ceil(q * sorted.length) - 1)];
  console.log(
    `${durations.length} weeks of ${sessions} sessions — p50 ${at(0.5).toFixed(0)} ms, p95 ${at(0.95).toFixed(0)} ms, first ${durations[0].toFixed(0)} ms`,
  );
  await prisma.$disconnect();
}

void main();
