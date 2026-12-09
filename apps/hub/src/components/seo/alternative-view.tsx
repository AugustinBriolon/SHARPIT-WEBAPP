import { Check } from 'lucide-react';
import { cn } from '@sharpit/app/lib/utils';
import { CONTAINER, HEADING, LEAD, RULE } from '@/components/landing/landing-parts';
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
import {
  articleNode,
  breadcrumbList,
  faqPage,
  jsonLdGraph,
  mobileApplication,
} from '@/seo/json-ld';
import type { CompetitorData } from '@/content/seo-competitors';
import { SEO_UI, type Locale } from '@/seo/locale';
import type { JsonLdCrumb } from '@/seo/json-ld';

type Props = { competitor: CompetitorData; locale: Locale; path: string; trail: JsonLdCrumb[] };

/** SharpIt against one competitor, in French at /alternatives or in English at /en/alternatives. */
export function AlternativeView({ competitor, locale, path, trail }: Props) {
  const t = SEO_UI[locale];
  const jsonLd = jsonLdGraph(
    articleNode({
      path,
      headline: competitor.h1,
      description: competitor.metaDescription,
      updatedAt: competitor.updatedAt,
      inLanguage: locale,
    }),
    mobileApplication(),
    breadcrumbList(trail, path),
    faqPage(competitor.faq),
  );

  return (
    <div className="bg-background text-foreground min-h-screen" lang={locale}>
      <JsonLdScript data={jsonLd} />
      <SeoHeader locale={locale} />

      <main className={cn(CONTAINER, 'py-8 sm:py-12')}>
        <SeoBreadcrumbs locale={locale} trail={trail} />

        <header className="max-w-3xl">
          <h1 className={cn(HEADING, 'text-3xl leading-tight sm:text-5xl')}>{competitor.h1}</h1>
          <p className={cn(LEAD, 'mt-4 text-base sm:text-xl')}>{competitor.tagline}</p>
          <SeoUpdated date={competitor.updatedAt} locale={locale} />
        </header>

        {/* 100-word direct answer (GEO / AI citation optimized) */}
        <DirectAnswerBox
          directAnswer={competitor.directAnswer}
          locale={locale}
          sharpitPunchline={competitor.sharpitSolution}
        />

        {/* Where the competitor shines; its limits stay out until a source backs them. */}
        <section aria-labelledby="competitor-pros" className="my-12 max-w-3xl">
          <h2 className={cn(HEADING, 'text-2xl sm:text-3xl')} id="competitor-pros">
            {t.altPros(competitor.name)}
          </h2>
          <ul className="text-muted-foreground marker:text-foreground/40 mt-4 list-disc space-y-2 ps-5 text-base">
            {competitor.honestCompetitorStrengths.map((pro) => (
              <li key={pro}>{pro}</li>
            ))}
          </ul>
        </section>

        {/* Detailed feature matrix */}
        <section aria-labelledby="comparison-matrix" className="my-16">
          <h2 className={cn(HEADING, 'text-2xl sm:text-3xl')} id="comparison-matrix">
            {t.altMatrix(competitor.name)}
          </h2>
          <p className="text-muted-foreground mt-2 text-sm">{t.altMatrixLead(competitor.name)}</p>

          <div className="mt-6 overflow-x-auto">
            <table className="w-full border-collapse text-left text-[13px] sm:text-sm">
              <thead>
                <tr className={cn(RULE, 'text-muted-foreground border-b')}>
                  <th className="py-3 pr-3 font-medium">{t.feature}</th>
                  <th className="text-foreground px-2 py-3 font-medium sm:px-4">SharpIt</th>
                  <th className="px-2 py-3 font-medium sm:px-4">{competitor.name}</th>
                </tr>
              </thead>
              <tbody className="divide-border/60 divide-y">
                {competitor.comparisonRows.map((row) => (
                  <tr key={row.feature} className="align-top">
                    <td className="text-foreground py-4 pr-3 font-medium">{row.feature}</td>
                    <td className="text-foreground px-2 py-4 sm:px-4">
                      <div className="flex items-start gap-1.5">
                        {row.winner === 'sharpit' ? (
                          <Check
                            aria-label={t.advantage}
                            className="mt-0.5 size-4 shrink-0"
                            role="img"
                          />
                        ) : null}
                        <span>{row.sharpit}</span>
                      </div>
                    </td>
                    <td className="text-muted-foreground px-2 py-4 sm:px-4">
                      <div className="flex items-start gap-1.5">
                        {row.winner === 'competitor' ? (
                          <Check
                            aria-label={t.advantage}
                            className="mt-0.5 size-4 shrink-0"
                            role="img"
                          />
                        ) : null}
                        <span>{row.competitor}</span>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        {/* FAQ Section */}
        <SeoFaqSection items={competitor.faq} locale={locale} />

        {/* CTA Banner */}
        <SeoCtaBanner locale={locale} subtitle={t.altCtaSubtitle} title={t.altCtaTitle} />
      </main>

      <SeoFooter locale={locale} />
    </div>
  );
}
