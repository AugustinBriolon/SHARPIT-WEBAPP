import { createHash } from 'node:crypto';

/** A page's words and the date it claims they last changed. */
export type DatedCopy = { path: string; updatedAt: string; copy: unknown };
/** What the repository last recorded for a page. */
export type RecordedCopy = { updatedAt: string; hash: string };
export type CopyLedger = Record<string, RecordedCopy>;

/** A short fingerprint of a page's words; its own date is left out, so a bump alone is no change. */
export function copyHash(copy: unknown): string {
  const words = JSON.stringify(copy, (key, value) => (key === 'updatedAt' ? undefined : value));
  return createHash('sha256').update(words).digest('hex').slice(0, 16);
}

/**
 * The pages whose words changed while their date stayed: the sitemap would hide the change from
 * search engines (ADR-257). A second edit on the page's own day is fine.
 */
export function undatedChanges(
  pages: readonly DatedCopy[],
  ledger: CopyLedger,
  today: string,
): string[] {
  return pages
    .filter(({ path, updatedAt, copy }) => {
      const recorded = ledger[path];
      return (
        recorded !== undefined &&
        recorded.hash !== copyHash(copy) &&
        recorded.updatedAt === updatedAt &&
        updatedAt !== today
      );
    })
    .map(({ path }) => path);
}

export function ledgerOf(pages: readonly DatedCopy[]): CopyLedger {
  return Object.fromEntries(
    pages.map(({ path, updatedAt, copy }) => [path, { updatedAt, hash: copyHash(copy) }]),
  );
}
