import { addHours, subHours } from 'date-fns';
import { prisma } from '@sharpit/db/client';
import { hasProAccess } from '@sharpit/app/lib/access/tier';
import { aiCostUsd } from '@sharpit/app/lib/admin/ai-cost';
import {
  AI_BUDGET_WARNING_HEADER,
  RETRY_AFTER_HEADER,
  aiBudgetWarningMessage,
  dailyBudgetUsd,
  formatRetryDuration,
  questionsFor,
  type CoachQuota,
} from '@sharpit/app/lib/access/ai-budget-shared';

/**
 * Global cost ceiling for the coach conversation surface (chat/plan/adapt),
 * distinct from the per-endpoint rate limiters in rate-limit.ts (those cap
 * request *frequency*; this caps daily *spend* in dollars, ADR-169). Scoped to the
 * 'coach' AiUsageEvent feature only — session-narrative analysis is gated by
 * Pro alone (narrative-access.ts) and must not eat into or be eaten into by
 * this budget. Coaching is Pro-only (ADR-097): the Free budget only caps the
 * onboarding's first-week preview. The budgets
 * themselves live in ai-budget-shared.ts, so the Pro page can quote them.
 */

/**
 * Rolling window, not a calendar-day reset: usage counts if it happened in
 * the last 24h, sliding with `now` rather than resetting at local midnight.
 * A fixed midnight reset lets an athlete spend a full budget at 23:59 and
 * another at 00:01 — two budgets within minutes. The rolling window closes
 * that: hitting the cap at 15:00 means waiting for that usage to age past
 * 24h, i.e. back below the cap around 15:00 the next day, not "at midnight".
 */
const BUDGET_WINDOW_HOURS = 24;

/** Ratio of the daily budget at which a still-allowed athlete gets a heads-up before the cutoff. */
const WARNING_THRESHOLD_RATIO = 0.8;

export type AiBudgetStatus = {
  allowed: boolean;
  isPro: boolean;
  warning: boolean;
  /** Seconds until the rolling window frees enough budget — set only when `allowed` is false. */
  retryAfterSeconds: number | null;
};

type CoachCall = {
  createdAt: Date;
  model: string | null;
  inputTokens: number | null;
  outputTokens: number | null;
  cacheReadTokens: number | null;
};

/** What one recorded coach call cost, at the gateway's list prices (ADR-104). */
function callCostUsd(call: CoachCall): number {
  return aiCostUsd({
    model: call.model,
    feature: 'coach',
    inputTokens: call.inputTokens ?? 0,
    outputTokens: call.outputTokens ?? 0,
    cacheReadTokens: call.cacheReadTokens ?? 0,
  });
}

/**
 * Walks the calls oldest-first, dropping them until the remaining spend clears
 * the budget — the moment that dropped call ages past the window is the real
 * "available again" time.
 */
function retryAfterSeconds(calls: { createdAt: Date; usd: number }[], budget: number): number {
  let remaining = calls.reduce((sum, call) => sum + call.usd, 0);
  for (const call of calls) {
    remaining -= call.usd;
    if (remaining < budget) {
      const availableAt = addHours(call.createdAt, BUDGET_WINDOW_HOURS);
      return Math.max(1, Math.ceil((availableAt.getTime() - Date.now()) / 1000));
    }
  }
  // Defensive fallback — only reached when the spend is not over budget at all.
  return BUDGET_WINDOW_HOURS * 3600;
}

/** The athlete's tier, budget and coach spend over the rolling window. */
async function readCoachSpend(athleteId: string) {
  const since = subHours(new Date(), BUDGET_WINDOW_HOURS);
  const [profile, calls] = await Promise.all([
    prisma.athleteProfile.findUnique({ where: { id: athleteId }, select: { tier: true } }),
    prisma.aiUsageEvent.findMany({
      where: { athleteId, feature: 'coach', createdAt: { gte: since } },
      select: {
        createdAt: true,
        model: true,
        inputTokens: true,
        outputTokens: true,
        cacheReadTokens: true,
      },
      orderBy: { createdAt: 'asc' },
    }),
  ]);
  const isPro = hasProAccess(profile?.tier ?? 'FREE');
  const pricedCalls = calls.map((call) => ({ createdAt: call.createdAt, usd: callCostUsd(call) }));
  return {
    isPro,
    budget: dailyBudgetUsd(isPro),
    usedRecently: pricedCalls.reduce((sum, call) => sum + call.usd, 0),
    pricedCalls,
  };
}

/** Read-only check — never spends anything itself, the AiUsageEvent rows recordAiUsage already writes are the ledger. */
export async function ensureFreeAiBudget(athleteId: string): Promise<AiBudgetStatus> {
  // Local next dev: no Free token ceiling — same posture as rate-limit bypass.
  if (process.env.NODE_ENV === 'development') {
    return { allowed: true, isPro: true, warning: false, retryAfterSeconds: null };
  }

  const { isPro, budget, usedRecently, pricedCalls } = await readCoachSpend(athleteId);
  const allowed = usedRecently < budget;

  return {
    allowed,
    isPro,
    warning: allowed && usedRecently >= budget * WARNING_THRESHOLD_RATIO,
    retryAfterSeconds: allowed ? null : retryAfterSeconds(pricedCalls, budget),
  };
}

/** What is left of the coach budget, in questions — the coach's gauge reads it. */
export async function coachQuota(athleteId: string): Promise<CoachQuota> {
  const { isPro, budget, usedRecently, pricedCalls } = await readCoachSpend(athleteId);
  if (!isPro) {
    // No coach questions without Pro (ADR-097): the Free budget is the onboarding preview's.
    return {
      isPro,
      dailyQuestions: 0,
      remainingQuestions: 0,
      usedRatio: 1,
      retryAfterSeconds: null,
    };
  }
  const spent = usedRecently >= budget;
  return {
    isPro,
    dailyQuestions: questionsFor(budget),
    remainingQuestions: questionsFor(budget - usedRecently),
    usedRatio: Math.min(1, usedRecently / budget),
    retryAfterSeconds: spent ? retryAfterSeconds(pricedCalls, budget) : null,
  };
}

export function aiBudgetResponseBody(
  retryAfterSeconds: number,
  isPro = false,
): {
  error: string;
  retryAfterSeconds: number;
} {
  const wait = formatRetryDuration(retryAfterSeconds);
  return {
    error: isPro
      ? `Tu as atteint ta limite d'échanges avec le coach pour les dernières 24h. Réessaie dans ${wait}.`
      : `Tu as atteint ta limite d'échanges avec le coach. Réessaie dans ${wait}, ou passe Pro pour un plafond plus élevé.`,
    retryAfterSeconds,
  };
}

export { AI_BUDGET_WARNING_HEADER, RETRY_AFTER_HEADER, aiBudgetWarningMessage };

/** Merges the warning header onto a coach route's response headers when the budget check flagged one. */
export function withAiBudgetWarningHeader<T extends Record<string, string>>(
  headers: T,
  warning: boolean,
): T | (T & Record<typeof AI_BUDGET_WARNING_HEADER, string>) {
  return warning ? { ...headers, [AI_BUDGET_WARNING_HEADER]: '1' } : headers;
}
