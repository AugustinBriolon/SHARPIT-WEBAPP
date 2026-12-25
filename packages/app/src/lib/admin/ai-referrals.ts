import type { AiReferralSource } from '@sharpit/app/lib/seo/ai-referrals';

/** What /admin shows of the visits AI assistants sent to sharpit.app (ADR-195). */
export type AdminAiReferrals = {
  windowDays: number;
  total: number;
  bySource: { source: AiReferralSource; visits: number }[];
  topPages: { path: string; visits: number }[];
};

export const AI_REFERRAL_WINDOW_DAYS = 30;
const TOP_PAGES = 8;

/** The window's day × assistant × landing page counts, read per assistant and per page. */
export function summarizeAiReferrals(
  rows: readonly { source: AiReferralSource; path: string; visits: number }[],
  windowDays = AI_REFERRAL_WINDOW_DAYS,
): AdminAiReferrals {
  const ranked = <K extends string>(key: (row: (typeof rows)[number]) => K) => {
    const totals = new Map<K, number>();
    for (const row of rows) {
      totals.set(key(row), (totals.get(key(row)) ?? 0) + row.visits);
    }
    return [...totals].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
  };
  return {
    windowDays,
    total: rows.reduce((sum, row) => sum + row.visits, 0),
    bySource: ranked((row) => row.source).map(([source, visits]) => ({ source, visits })),
    topPages: ranked((row) => row.path)
      .slice(0, TOP_PAGES)
      .map(([path, visits]) => ({ path, visits })),
  };
}
