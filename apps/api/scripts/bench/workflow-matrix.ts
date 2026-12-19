/**
 * Every coaching workflow, judged (ADR-207): sports × levels × phases × situations.
 *
 *   yarn api bench:plan:workflows            # pass rate, failures by expectation
 *   WORKFLOW_FAILING=1 yarn api bench:plan:workflows   # with the failing workflows
 */
import { allWorkflows, judge } from '@sharpit/server/lib/coach/plan/week-engine/workflow-matrix';

const workflows = allWorkflows();
const byExpectation = new Map<string, string[]>();
let passed = 0;
for (const workflow of workflows) {
  const { failures } = judge(workflow);
  if (failures.length === 0) {
    passed += 1;
  }
  for (const failure of failures) {
    const [name] = failure.split(': ');
    byExpectation.set(name, [
      ...(byExpectation.get(name) ?? []),
      `${workflow.id} (${failure.slice(name.length + 2)})`,
    ]);
  }
}
console.log(
  `${passed} / ${workflows.length} workflows pass (${((passed / workflows.length) * 100).toFixed(1)} %)`,
);
for (const [name, failing] of [...byExpectation].sort((a, b) => b[1].length - a[1].length)) {
  console.log(`  ${failing.length} × ${name}`);
  if (process.env.WORKFLOW_FAILING) {
    for (const id of failing.slice(0, 6)) {
      console.log(`      ${id}`);
    }
  }
}
