type Weighing = { measuredAt: Date; source?: string };

/**
 * The weighings read on the scale that gave the latest one (ADR-262). Two brands put the same body
 * on different footings (14.5 % of fat on one, 9 % on the next): one line through both would show a
 * fall that never happened. Weight itself agrees from scale to scale and is not filtered.
 */
export function onLatestScale<Row extends Weighing>(rows: readonly Row[]): Row[] {
  const latest = rows.reduce<Row | null>(
    (found, row) => (found && found.measuredAt >= row.measuredAt ? found : row),
    null,
  );
  return rows.filter((row) => row.source === latest?.source);
}
