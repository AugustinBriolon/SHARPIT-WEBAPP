import { ArrowUpRight } from 'lucide-react';
import { buttonVariants } from '@sharpit/ui/components/ui/button';
import { cn } from '@sharpit/app/lib/utils';
import { CONTAINER, DATA, HEADING, LEAD } from '@/components/landing/landing-parts';
import { DirectAnswerBox } from '@/components/seo/direct-answer-box';
import {
  SeoBreadcrumbs,
  SeoCtaBanner,
  SeoFaqSection,
  SeoFooter,
  SeoHeader,
  SeoUpdated,
} from '@/components/seo/seo-shell';
import { JsonLdScript } from '@/components/seo/json-ld-script';
import { articleNode, breadcrumbList, faqPage, jsonLdGraph } from '@/seo/json-ld';
import type { RoundupData } from '@/content/seo-roundups';
import type { JsonLdCrumb } from '@/seo/json-ld';
import { SEO_UI, type Locale } from '@/seo/locale';

type Props = { roundup: RoundupData; locale: Locale; path: string; trail: JsonLdCrumb[] };

/** A ranked comparison of apps, in French at /comparatifs or in English under /en. */
export function RoundupView({ roundup, locale, path, trail }: Props) {
  const t = SEO_UI[locale];
  const jsonLd = jsonLdGraph(
    articleNode({
      path,
      headline: roundup.h1,
      description: roundup.metaDescription,
      updatedAt: roundup.updatedAt,
      inLanguage: locale,
    }),
    {
      '@type': 'ItemList',
      name: roundup.h1,
      itemListElement: roundup.apps.map((app) => ({
        '@type': 'ListItem',
        position: app.rank,
        name: app.name,
        description: app.verdict,
      })),
    },
    breadcrumbList(trail, path),
    faqPage(roundup.faq),
  );

  return (
    <div className="bg-background text-foreground min-h-screen" lang={locale}>
      <JsonLdScript data={jsonLd} />
      <SeoHeader locale={locale} />

      <main className={cn(CONTAINER, 'py-8 sm:py-12')}>
        <SeoBreadcrumbs locale={locale} trail={trail} />

        <header className="max-w-3xl">
          <h1 className={cn(HEADING, 'text-3xl leading-tight sm:text-5xl')}>{roundup.h1}</h1>
          <p className={cn(LEAD, 'mt-4 text-base sm:text-xl')}>{roundup.tagline}</p>
          <SeoUpdated date={roundup.updatedAt} locale={locale} />
        </header>

        {/* 100-word direct answer (GEO / AI citation optimized) */}
        <DirectAnswerBox directAnswer={roundup.directAnswer} locale={locale} />

        {/* Selection criteria */}
        <section aria-labelledby="criteria-heading" className="my-12 max-w-3xl">
          <h2 className={cn(HEADING, 'text-2xl sm:text-3xl')} id="criteria-heading">
            {t.criteria}
          </h2>
          <ul className="text-muted-foreground marker:text-foreground/40 mt-4 list-disc space-y-2 ps-5 text-base">
            {roundup.selectionCriteria.map((criterion) => (
              <li key={criterion}>{criterion}</li>
            ))}
          </ul>
        </section>

        {/* Apps list */}
        <section aria-labelledby="apps-list-heading" className="my-16 max-w-4xl space-y-12">
          <h2 className="sr-only" id="apps-list-heading">
            {t.ranking}
          </h2>

          {roundup.apps.map((app) => (
            <article
              key={app.name}
              className="bg-card border-border rounded-3xl border p-6 sm:p-10"
            >
              <div className="flex items-baseline gap-4">
                <span className={cn(DATA, 'text-muted-foreground text-xl sm:text-2xl')}>
                  {app.rank}
                </span>
                <div>
                  <h3 className={cn(HEADING, 'text-foreground text-xl sm:text-2xl')}>{app.name}</h3>
                  <p className="text-muted-foreground mt-1 text-sm">{app.bestFor}</p>
                  <p className="text-foreground mt-1 text-sm">{app.pricing}</p>
                </div>
              </div>

              <div className="mt-8 grid gap-6 sm:grid-cols-2">
                <div>
                  <h4 className="text-foreground text-sm font-medium">{t.strengths}</h4>
                  <ul className="text-muted-foreground marker:text-foreground/40 mt-2 list-disc space-y-2 ps-5 text-sm">
                    {app.strengths.map((line) => (
                      <li key={line}>{line}</li>
                    ))}
                  </ul>
                </div>
                <div>
                  <h4 className="text-foreground text-sm font-medium">{t.limits}</h4>
                  <ul className="text-muted-foreground marker:text-foreground/40 mt-2 list-disc space-y-2 ps-5 text-sm">
                    {app.weaknesses.map((line) => (
                      <li key={line}>{line}</li>
                    ))}
                  </ul>
                </div>
              </div>

              <p className="border-border text-foreground mt-8 border-t pt-5 text-sm">
                <span className="font-medium">{t.verdict}</span>
                {app.verdict}
              </p>

              {app.rank === 1 ? (
                <a
                  href="https://web.sharpit.app/demo"
                  rel="nofollow"
                  className={buttonVariants({
                    size: 'default',
                    className: 'mt-6 px-5 font-medium',
                  })}
                >
                  <span>{t.roundupDemo}</span>
                  <ArrowUpRight className="ml-1.5 size-4" aria-hidden />
                </a>
              ) : null}
            </article>
          ))}
        </section>

        {/* FAQ Section */}
        <SeoFaqSection items={roundup.faq} locale={locale} />

        {/* CTA Banner */}
        <SeoCtaBanner locale={locale} subtitle={t.roundupCtaSubtitle} title={t.roundupCtaTitle} />
      </main>

      <SeoFooter locale={locale} />
    </div>
  );
}
