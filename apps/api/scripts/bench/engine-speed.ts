/**
 * Engine CPU per week on the replay corpus (ADR-203): every week built `--rounds` times, warm.
 *
 *   yarn api bench:plan:speed --corpus corpus.json --rounds 50
 */
import { readFileSync } from 'node:fs';
import { performance } from 'node:perf_hooks';
import { parseArgs } from 'node:util';
import { buildWeek } from '@sharpit/server/lib/coach/plan/week-engine/week-engine';
import { benchWeeks } from './bench-weeks';

const { values: args } = parseArgs({
  options: {
    corpus: { type: 'string' },
    rounds: { type: 'string', default: '50' },
    // Shift every history instant a few ms per round: caches keyed by instant then miss, as they
    // do in production where each generation reads a history the process has not seen.
    fresh: { type: 'boolean', default: false },
  },
});
const weeks = benchWeeks(JSON.parse(readFileSync(args.corpus!, 'utf8')));
const rounds = Number(args.rounds);
for (const week of weeks) {
  buildWeek(week.input); // warm
}
const perWeek: number[] = [];
for (const week of weeks) {
  // Fresh: a deep copy per round with every history instant moved a few ms, so no cache keyed by
  // object or by instant carries over from one round to the next.
  const inputs = Array.from({ length: rounds }, (_, i) => {
    if (!args.fresh) {
      return week.input;
    }
    const copy = structuredClone(week.input);
    copy.gate = {
      ...copy.gate,
      dailyTrainingStress: copy.gate.dailyTrainingStress.map((entry) => ({
        ...entry,
        date: new Date(new Date(entry.date).getTime() + i + 1),
      })),
    };
    return copy;
  });
  const began = performance.now();
  for (const input of inputs) {
    buildWeek(input);
  }
  perWeek.push(((performance.now() - began) / rounds) * 1000);
}
perWeek.sort((a, b) => a - b);
const at = (q: number) => perWeek[Math.min(perWeek.length - 1, Math.ceil(q * perWeek.length) - 1)];
console.log(
  `${weeks.length} weeks × ${rounds} — p50 ${at(0.5).toFixed(1)} µs, p95 ${at(0.95).toFixed(1)} µs, max ${at(1).toFixed(1)} µs`,
);
