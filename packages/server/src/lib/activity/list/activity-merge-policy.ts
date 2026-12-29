import type { Prisma } from '@prisma/client';
import type { IntegrationId } from '@sharpit/app/lib/integrations/shared/client-sync';
import { outranks, type IntegrationSourcePrefs } from '@sharpit/app/lib/integrations/source-prefs';
import {
  sourceIncludes,
  type MatchedActivity,
} from '@sharpit/server/lib/activity/list/activity-dedup';
import {
  fillMissingActivityUpdate,
  fillMissingScalar,
  isBlankActivityValue,
  type ActivityFillSnapshot,
} from '@sharpit/server/lib/activity/list/activity-fill-missing';

export type ActivityProvider = Extract<IntegrationId, 'garmin' | 'strava' | 'apple-health'>;

type Recorded = Pick<MatchedActivity, 'garminId' | 'stravaId' | 'source'>;

/** What the athlete may have written themselves: no source ever replaces it, only fills it. */
const ATHLETE_OWNED_KEYS = ['title', 'rpe', 'feeling', 'notes'] as const;

const METRIC_KEYS = ['runMetrics', 'bikeMetrics', 'swimMetrics', 'hikeMetrics'] as const;

/** The other providers that already recorded this session. */
export function otherRecorders(row: Recorded, provider: ActivityProvider): ActivityProvider[] {
  const recorded: Record<ActivityProvider, boolean> = {
    garmin: Boolean(row.garminId) || sourceIncludes(row.source, 'garmin'),
    strava: Boolean(row.stravaId) || sourceIncludes(row.source, 'strava'),
    'apple-health': sourceIncludes(row.source, 'apple-health'),
  };
  return (Object.keys(recorded) as ActivityProvider[]).filter(
    (id) => id !== provider && recorded[id],
  );
}

/**
 * Whether a provider's session wins over the ones others recorded: it comes before each of them in the
 * athlete's order for activities (ADR-247). Strava leading still never replaces a measure: a merged
 * session is read by the coach, and Strava's data must not reach a model (ADR-126).
 */
export function leadsActivity(
  prefs: IntegrationSourcePrefs,
  provider: ActivityProvider,
  row: Recorded,
): boolean {
  return outranks(prefs, 'activities', provider, otherRecorders(row, provider));
}

/** A leading source never blanks what another one measured. */
function withoutBlankMetrics(value: unknown): unknown {
  const upsert = (value as { upsert?: { create?: unknown; update?: Record<string, unknown> } })
    ?.upsert;
  if (!upsert?.update) {
    return value;
  }
  const update = Object.fromEntries(
    Object.entries(upsert.update).filter(([, measure]) => !isBlankActivityValue(measure)),
  );
  return { upsert: { ...upsert, update } };
}

/**
 * A provider's patch for a session another source recorded first (ADR-103, ADR-247). Leading, its
 * measures replace the others'; otherwise it only fills what is blank. The keys in `always` — its id,
 * the merged source — land either way, and the athlete's own words and ratings always stay.
 */
export function activityMergePatch(
  existing: ActivityFillSnapshot,
  enrichment: Prisma.ActivityUpdateInput,
  leads: boolean,
  always: readonly string[],
): Prisma.ActivityUpdateInput {
  if (!leads) {
    return fillMissingActivityUpdate(existing, enrichment, { always });
  }
  const patch: Record<string, unknown> = { ...enrichment };
  for (const key of METRIC_KEYS) {
    if (patch[key] !== undefined) {
      patch[key] = withoutBlankMetrics(patch[key]);
    }
  }
  for (const key of ATHLETE_OWNED_KEYS) {
    const filled = fillMissingScalar(existing[key], patch[key] as string | number | null);
    if (filled === undefined) {
      delete patch[key];
    } else {
      patch[key] = filled;
    }
  }
  return patch as Prisma.ActivityUpdateInput;
}
