import Link from 'next/link';
import { LANDING_MORNING } from '@sharpit/app/lib/landing/landing-copy';
import { cn } from '@sharpit/app/lib/utils';
import { CONTAINER, HEADING, LEAD } from '@/components/landing/landing-parts';
import { MorningWidget } from '@/components/landing/landing-morning';
import { DirectAnswerBox } from '@/components/seo/direct-answer-box';
import { JsonLdScript } from '@/components/seo/json-ld-script';
import {
  SeoBreadcrumbs,
  SeoCtaBanner,
  SeoFaqSection,
  SeoFooter,
  SeoHeader,
  SeoUpdated,
} from '@/components/seo/seo-shell';
import { EN_MORNING } from '@/content/en/pages';
import { guideLinks } from '@/content/published-articles';
import type { PillarData } from '@/content/seo-pillars';
import {
  articleNode,
  breadcrumbList,
  faqPage,
  jsonLdGraph,
  mobileApplication,
} from '@/seo/json-ld';
import { SEO_UI, type Locale } from '@/seo/locale';

/** A sport's pillar page, in French at `/<slug>` or in English at `/en/<slug>`. */
export function PillarView({
  pillar,
  locale,
  path,
}: {
  pillar: PillarData;
  locale: Locale;
  path: string;
}) {
  const t = SEO_UI[locale];
  const morning = locale === 'en' ? EN_MORNING : LANDING_MORNING;
  const trail = [{ label: t.home, href: t.homeHref }, { label: pillar.sport }];
  const jsonLd = jsonLdGraph(
    articleNode({
      path,
      headline: pillar.h1,
      description: pillar.metaDescription,
      updatedAt: pillar.updatedAt,
      inLanguage: locale,
    }),
    mobileApplication(),
    breadcrumbList(trail, path),
    faqPage(pillar.faq),
  );
  return (
    <div className="bg-background text-foreground min-h-screen" lang={locale}>
      <JsonLdScript data={jsonLd} />
      <SeoHeader locale={locale} />
      <main className={cn(CONTAINER, 'py-8 sm:py-12')}>
        <SeoBreadcrumbs locale={locale} trail={trail} />
        <header className="max-w-3xl">
          <h1 className={cn(HEADING, 'mt-3 text-3xl leading-tight sm:text-5xl')}>{pillar.h1}</h1>
          <p className={cn(LEAD, 'mt-4 text-base sm:text-xl')}>{pillar.tagline}</p>
          <SeoUpdated date={pillar.updatedAt} locale={locale} />
        </header>

        <DirectAnswerBox
          directAnswer={pillar.directAnswer}
          locale={locale}
          sharpitPunchline={pillar.calloutText}
        />

        {/* The product, not a description of it: the morning decision the page talks about. */}
        <section
          aria-labelledby="morning-heading"
          className="my-16 grid max-w-5xl items-start gap-8 md:grid-cols-[minmax(0,1fr)_minmax(0,1.3fr)]"
        >
          <div>
            <h2 className={cn(HEADING, 'text-2xl sm:text-3xl')} id="morning-heading">
              {morning.title}
            </h2>
            <p className="text-muted-foreground mt-3 text-base">{morning.lead}</p>
          </div>
          <div className="bg-card border-border rounded-3xl border p-6 sm:p-8">
            <MorningWidget copy={morning.example} />
          </div>
        </section>

        <section aria-labelledby="how-heading" className="my-16 max-w-3xl">
          <h2 className={cn(HEADING, 'text-2xl sm:text-3xl')} id="how-heading">
            {t.pillarHow}
          </h2>
          <div className="mt-8 space-y-8">
            {pillar.blocks.map((block) => (
              <div key={block.title}>
                <h3 className="text-foreground text-lg font-medium">{block.title}</h3>
                <p className="text-muted-foreground mt-2 text-base leading-relaxed">{block.body}</p>
              </div>
            ))}
          </div>
        </section>

        <section aria-labelledby="compare-heading" className="my-16 max-w-3xl">
          <h2 className={cn(HEADING, 'text-2xl sm:text-3xl')} id="compare-heading">
            {t.pillarCompare}
          </h2>
          <div className="mt-6 overflow-x-auto">
            <table className="w-full border-collapse text-left text-[13px] sm:text-base">
              <thead>
                <tr className="border-border/60 text-muted-foreground border-b">
                  <th className="py-3 pr-3 font-medium">{t.situation}</th>
                  <th className="px-2 py-3 font-medium sm:px-4">{t.fixedPlan}</th>
                  <th className="text-foreground px-2 py-3 font-medium sm:px-4">SharpIt</th>
                </tr>
              </thead>
              <tbody>
                {pillar.rows.map((row) => (
                  <tr key={row.topic} className="border-border/40 border-b align-top">
                    <th className="text-foreground py-3 pr-3 font-medium">{row.topic}</th>
                    <td className="text-muted-foreground px-2 py-3 sm:px-4">{row.fixedPlan}</td>
                    <td className="text-foreground px-2 py-3 sm:px-4">{row.sharpit}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        <SeoFaqSection items={pillar.faq} locale={locale} />

        {pillar.guides?.length ? (
          <section aria-labelledby="guides-heading" className="my-16 max-w-3xl">
            <h2 className={cn(HEADING, 'text-2xl sm:text-3xl')} id="guides-heading">
              {t.guides}
            </h2>
            <ul className="mt-6 space-y-3">
              {guideLinks(pillar.guides).map((link) => (
                <li key={link.href}>
                  <Link
                    className="text-base font-medium underline underline-offset-4"
                    href={link.href}
                  >
                    {link.label}
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        ) : null}

        <section aria-labelledby="related-heading" className="my-16 max-w-3xl">
          <h2 className={cn(HEADING, 'text-2xl sm:text-3xl')} id="related-heading">
            {t.related}
          </h2>
          <ul className="mt-6 space-y-3">
            {pillar.related.map((link) => (
              <li key={link.href}>
                <Link
                  className="text-base font-medium underline underline-offset-4"
                  href={link.href}
                >
                  {link.label}
                </Link>
              </li>
            ))}
          </ul>
        </section>
        <SeoCtaBanner locale={locale} />
      </main>
      <SeoFooter locale={locale} />
    </div>
  );
}
