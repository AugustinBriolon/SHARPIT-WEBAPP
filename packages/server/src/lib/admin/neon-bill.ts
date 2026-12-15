import { neonBillUsd, type MonthlyBill } from '@sharpit/app/lib/admin/business-costs';
import { redis } from '@sharpit/server/lib/redis';

/**
 * Neon's bill for the running billing period, read from Neon's API for /admin (ADR-197). Neon
 * refreshes its usage figures a few times a day at most, so the answer is kept 24 hours in Redis:
 * one API call a day however often /admin is opened. A failed read shows no Neon line rather than a
 * guess, and is not retried for an hour.
 */

const CACHE_KEY = 'admin:neon-bill:v1';
const CACHE_SECONDS = 24 * 3600;
const RETRY_AFTER_MS = 3600_000;

type NeonProject = {
  project: {
    compute_time_seconds?: number;
    synthetic_storage_size?: number;
    consumption_period_start?: string;
  };
};

let lastFailureAt = 0;

export async function loadNeonBill(now = Date.now()): Promise<MonthlyBill | null> {
  const apiKey = process.env.NEON_API_KEY;
  const projectId = process.env.NEON_PROJECT_ID;
  if (!apiKey || !projectId || now - lastFailureAt < RETRY_AFTER_MS) {
    return null;
  }

  const cached = await redis?.get<MonthlyBill>(CACHE_KEY).catch(() => null);
  if (cached) {
    return cached;
  }

  try {
    const response = await fetch(`https://console.neon.tech/api/v2/projects/${projectId}`, {
      headers: { Authorization: `Bearer ${apiKey}`, Accept: 'application/json' },
      signal: AbortSignal.timeout(5000),
    });
    if (!response.ok) {
      throw new Error(`Neon API answered ${response.status}`);
    }
    const { project } = (await response.json()) as NeonProject;
    const bill: MonthlyBill = {
      label: `Neon, depuis le ${periodStart(project.consumption_period_start)}`,
      usd: neonBillUsd({
        computeTimeSeconds: project.compute_time_seconds ?? 0,
        storageBytes: project.synthetic_storage_size ?? 0,
      }),
    };
    await redis?.set(CACHE_KEY, bill, { ex: CACHE_SECONDS }).catch(() => undefined);
    return bill;
  } catch (error) {
    lastFailureAt = now;
    console.error('[admin] Neon bill unread', error);
    return null;
  }
}

function periodStart(iso: string | undefined): string {
  if (!iso) {
    return '1er';
  }
  const date = new Date(iso);
  return date.getUTCDate() === 1
    ? '1er'
    : date.toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', timeZone: 'UTC' });
}

/** Test seam: forget a failure so the next call reads Neon again. */
export function resetNeonBillFailure(): void {
  lastFailureAt = 0;
}
