import Link from 'next/link';
import { ArrowUpRight, ChevronRight } from 'lucide-react';
import { buttonVariants } from '@sharpit/ui/components/ui/button';
import { cn } from '@sharpit/app/lib/utils';
import { HEADING } from '@/components/landing/landing-parts';
import { SiteNav } from '@/components/site/site-chrome';
import { ABOUT_PUBLISHER } from '@/content/about';
import { AUTHOR_PATH } from '@/content/author';
import { longDay, SEO_UI, type Locale } from '@/seo/locale';

export type SeoCrumb = { label: string; href?: string };

/** « Mis à jour le 26 novembre 2026 »: the copy's real date, shown under the title. */
export function SeoUpdated({
  date,
  locale = 'fr',
  byline = true,
}: {
  date: string;
  locale?: Locale;
  byline?: boolean;
}) {
  const t = SEO_UI[locale];
  return (
    <p className="text-muted-foreground mt-4 text-sm">
      {byline ? (
        <>
          {t.by}{' '}
          <Link
            className="text-foreground underline-offset-4 hover:underline"
            href={AUTHOR_PATH}
            rel="author"
          >
            {ABOUT_PUBLISHER}
          </Link>
          {' · '}
        </>
      ) : null}
      {t.updated} <time dateTime={date}>{longDay(date, locale)}</time>
    </p>
  );
}

export function SeoHeader({ locale = 'fr' }: { locale?: Locale }) {
  return <SiteNav locale={locale} spacer />;
}

export function SeoBreadcrumbs({
  trail,
  locale = 'fr',
}: {
  trail: readonly SeoCrumb[];
  locale?: Locale;
}) {
  return (
    <nav aria-label={SEO_UI[locale].breadcrumb} className="my-6">
      <ol className="text-muted-foreground flex flex-wrap items-center gap-1.5 text-xs sm:text-sm">
        {trail.map((crumb, i) => (
          <li key={crumb.label} className="flex items-center gap-1.5">
            {i > 0 ? <ChevronRight className="size-3.5 opacity-40" aria-hidden /> : null}
            {crumb.href ? (
              <Link className="hover:text-foreground transition-colors" href={crumb.href}>
                {crumb.label}
              </Link>
            ) : (
              <span aria-current="page" className="text-foreground font-medium">
                {crumb.label}
              </span>
            )}
          </li>
        ))}
      </ol>
    </nav>
  );
}

export function SeoFaqSection({
  items,
  locale = 'fr',
}: {
  items: readonly { question: string; answer: string }[];
  locale?: Locale;
}) {
  const t = SEO_UI[locale];
  if (!items.length) {
    return null;
  }

  return (
    <section aria-labelledby="faq-heading" className="border-border/60 my-16 border-t pt-12">
      <h2 className={cn(HEADING, 'text-foreground text-2xl sm:text-3xl')} id="faq-heading">
        {t.faqTitle}
      </h2>

      <div className="divide-border/60 mt-8 divide-y">
        {items.map((item) => (
          <div key={item.question} className="py-6 first:pt-0">
            <h3 className="text-foreground text-base font-medium sm:text-lg">{item.question}</h3>
            <p className="text-muted-foreground mt-2 text-base leading-relaxed">{item.answer}</p>
          </div>
        ))}
      </div>
    </section>
  );
}

/** The studies and pages a text rests on, last on the page. */
export function SeoSources({ sources }: { sources: readonly { label: string; href: string }[] }) {
  if (!sources.length) {
    return null;
  }
  return (
    <section aria-labelledby="sources-heading" className="my-12 max-w-3xl">
      <h2 className="text-foreground text-base font-medium" id="sources-heading">
        Sources
      </h2>
      <ul className="text-muted-foreground mt-3 space-y-2 text-sm">
        {sources.map((source) => (
          <li key={source.href}>
            <a
              className="underline underline-offset-4"
              href={source.href}
              rel="noopener noreferrer"
            >
              {source.label}
            </a>
          </li>
        ))}
      </ul>
    </section>
  );
}

export function SeoCtaBanner({
  locale = 'fr',
  title = SEO_UI[locale].ctaTitle,
  subtitle = SEO_UI[locale].ctaSubtitle,
}: {
  locale?: Locale;
  title?: string;
  subtitle?: string;
}) {
  return (
    <section
      aria-label="Appel à l’action"
      className="landing-night my-16 overflow-hidden rounded-3xl p-8 text-center sm:p-12"
    >
      <h2 className={cn(HEADING, 'text-foreground mx-auto max-w-2xl text-2xl sm:text-4xl')}>
        {title}
      </h2>
      <p className="mx-auto mt-4 max-w-xl text-sm leading-relaxed text-pretty text-(--landing-night-muted) sm:text-base">
        {subtitle}
      </p>
      <div className="mt-8 flex flex-wrap justify-center gap-4">
        <a
          className={buttonVariants({ size: 'lg', className: 'px-6 font-medium' })}
          href="https://web.sharpit.app/demo"
          rel="nofollow"
        >
          <span>{SEO_UI[locale].ctaButton}</span>
          <ArrowUpRight className="ml-1.5 size-4" aria-hidden />
        </a>
      </div>
    </section>
  );
}

export { SiteFooter as SeoFooter } from '@/components/site/site-chrome';
