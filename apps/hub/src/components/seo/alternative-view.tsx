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
          <p className="text-muted-foreground text-xs font-medium">{t.altKicker}</p>
          <h1 className={cn(HEADING, 'mt-3 text-3xl leading-tight sm:text-5xl')}>
            {competitor.h1}
          </h1>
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
        <section
          aria-labelledby="competitor-pros"
          className="border-border/60 bg-muted/10 my-12 max-w-3xl rounded-2xl border p-6"
        >
          <div className="text-foreground flex items-center gap-2 text-sm font-medium">
            <Check className="text-foreground size-4" aria-hidden />
            <h2 id="competitor-pros">{t.altPros(competitor.name)}</h2>
          </div>
          <ul className="text-muted-foreground mt-4 space-y-3 text-sm">
            {competitor.honestCompetitorStrengths.map((pro) => (
              <li key={pro} className="flex items-start gap-2.5">
                <span className="mt-1 size-1.5 shrink-0 rounded-full bg-emerald-500/60" />
                <span>{pro}</span>
              </li>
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
            <table className="w-full min-w-[36rem] border-collapse text-left text-sm">
              <thead>
                <tr className={cn(RULE, 'text-muted-foreground border-b')}>
                  <th className="py-3 pr-4 font-medium">{t.feature}</th>
                  <th className="text-foreground px-4 py-3 font-medium">SharpIt</th>
                  <th className="px-4 py-3 font-medium">{competitor.name}</th>
                </tr>
              </thead>
              <tbody className="divide-border/60 divide-y">
                {competitor.comparisonRows.map((row) => (
                  <tr key={row.feature} className="hover:bg-muted/10 transition-colors">
                    <td className="text-foreground py-4 pr-4 font-medium">{row.feature}</td>
                    <td className="text-foreground px-4 py-4">
                      <div className="flex items-center gap-2">
                        {row.winner === 'sharpit' ? (
                          <span className="text-foreground inline-flex size-5 shrink-0 items-center justify-center rounded-full bg-emerald-500/10">
                            <Check className="size-3" />
                          </span>
                        ) : null}
                        <span>{row.sharpit}</span>
                      </div>
                    </td>
                    <td className="text-muted-foreground px-4 py-4">
                      <div className="flex items-center gap-2">
                        {row.winner === 'competitor' ? (
                          <span className="text-foreground inline-flex size-5 shrink-0 items-center justify-center rounded-full bg-emerald-500/10">
                            <Check className="size-3" />
                          </span>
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
