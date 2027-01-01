import Link from 'next/link';
import { cn } from '@sharpit/app/lib/utils';
import { CONTAINER, HEADING } from '@/components/landing/landing-parts';
import { recentPages } from '@/content/site-sections';
import { longDay } from '@/seo/locale';

export const RECENT_ON_HOME = 6;

/**
 * The guides, tools and comparisons that changed last, linked from the home page: the page search
 * engines read most often is where they learn that another one changed (ADR-257).
 */
export function RecentPages() {
  return (
    <section
      aria-labelledby="recent-title"
      className={cn(CONTAINER, 'max-w-[840px] py-16 sm:py-24')}
    >
      <h2 className={cn(HEADING, 'text-2xl sm:text-3xl')} id="recent-title">
        Mis à jour récemment
      </h2>
      <ul className="divide-border border-border mt-8 divide-y border-y">
        {recentPages(RECENT_ON_HOME).map((page) => (
          <li key={page.href}>
            <Link
              className="group flex flex-col gap-1 py-4 sm:flex-row sm:items-baseline sm:justify-between sm:gap-8"
              href={page.href}
            >
              <span className="text-base font-medium underline-offset-4 group-hover:underline sm:text-lg">
                {page.title}
              </span>
              <time className="text-muted-foreground shrink-0 text-sm" dateTime={page.updatedAt}>
                {longDay(page.updatedAt)}
              </time>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
