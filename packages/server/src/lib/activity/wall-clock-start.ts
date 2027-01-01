import { appleHealthWallClockStart } from '@sharpit/server/lib/integrations/apple-health/apple-health-time';
import { athleteTimeZone } from '@sharpit/server/lib/athlete-time-zone';

/**
 * A session written by the athlete, its start as every source stores it: the clock on the wall,
 * written as UTC (ADR-258). The app sent the instant, and a lift at 17:52 stood at 16:52.
 * What is not an instant (no start, a bare day) is left for the schema to judge.
 */
export async function withWallClockStart(athleteId: string, body: unknown): Promise<unknown> {
  const date = (body as { date?: unknown } | null)?.date;
  if (typeof date !== 'string' || !date.includes('T') || Number.isNaN(Date.parse(date))) {
    return body;
  }
  const start = appleHealthWallClockStart(date, await athleteTimeZone(athleteId));
  return { ...(body as object), date: start.toISOString() };
}
