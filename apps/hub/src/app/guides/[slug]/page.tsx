import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { CheckCircle2, ShieldCheck, ListOrdered } from 'lucide-react';
import { cn } from '@sharpit/app/lib/utils';
import { CONTAINER, HEADING, LEAD } from '@/components/landing/landing-parts';
import { DirectAnswerBox } from '@/components/seo/direct-answer-box';
import {
  SeoBreadcrumbs,
  SeoCtaBanner,
  SeoFaqSection,
  SeoFooter,
  SeoHeader,
  SeoUpdated,
} from '@/components/seo/seo-shell';
import { LANDING_GATE_RULE_COUNT } from '@sharpit/app/lib/landing/landing-copy';
import { JsonLdScript } from '@/components/seo/json-ld-script';
import { articleNode, breadcrumbList, faqPage, jsonLdGraph } from '@/seo/json-ld';
import {
  PublishedArticleView,
  publishedArticleMetadata,
} from '@/components/seo/published-article-view';
import { findPublishedArticle, PUBLISHED_ARTICLES } from '@/content/published-articles';
import { allGuideSlugs, findGuide } from '@/content/seo-guides';

type Props = { params: Promise<{ slug: string }> };

export function generateStaticParams() {
  return [...allGuideSlugs(), ...PUBLISHED_ARTICLES.map((article) => article.slug)].map((slug) => ({
    slug,
  }));
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug } = await params;
  const guide = findGuide(slug);
  if (!guide) {
    const article = findPublishedArticle(slug);
    return article ? publishedArticleMetadata(article) : {};
  }

  return {
    title: `${guide.metaTitle} · Guide SharpIt`,
    description: guide.metaDescription,
    alternates: { canonical: `https://sharpit.app/guides/${guide.slug}` },
    robots: { index: true, follow: true },
    openGraph: {
      title: `${guide.metaTitle} · Guide SharpIt`,
      description: guide.metaDescription,
      url: `https://sharpit.app/guides/${guide.slug}`,
      siteName: 'SharpIt',
      type: 'article',
    },
  };
}

export default async function GuidePage({ params }: Props) {
  const { slug } = await params;
  const guide = findGuide(slug);

  if (!guide) {
    const article = findPublishedArticle(slug);
    if (!article) {
      notFound();
    }
    return <PublishedArticleView article={article} />;
  }

  const path = `/guides/${guide.slug}`;
  const trail = [
    { label: 'Accueil', href: '/' },
    { label: 'Guides', href: '/guides' },
    { label: guide.h1 },
  ];
  const jsonLd = jsonLdGraph(
    articleNode({
      path,
      headline: guide.h1,
      description: guide.metaDescription,
      updatedAt: guide.updatedAt,
    }),
    breadcrumbList(trail, path),
    faqPage(guide.faq),
  );

  return (
    <div className="bg-background text-foreground min-h-screen">
      <JsonLdScript data={jsonLd} />
      <SeoHeader />

      <main className={cn(CONTAINER, 'py-8 sm:py-12')}>
        <SeoBreadcrumbs trail={trail} />

        <header className="max-w-3xl">
          <p className="text-muted-foreground text-xs font-medium">Guide pratique d’endurance</p>
          <h1 className={cn(HEADING, 'mt-3 text-3xl leading-tight sm:text-5xl')}>{guide.h1}</h1>
          <p className={cn(LEAD, 'mt-4 text-base sm:text-xl')}>{guide.tagline}</p>
          <SeoUpdated date={guide.updatedAt} />
        </header>

        {/* 100-word direct answer (GEO / AI citation optimized) */}
        <DirectAnswerBox directAnswer={guide.directAnswer} sharpitPunchline={guide.calloutText} />

        {/* Step by step practical action plan */}
        <section aria-labelledby="steps-heading" className="my-16 max-w-3xl">
          <div className="text-muted-foreground flex items-center gap-2 text-xs font-medium">
            <ListOrdered className="text-highlight size-4" aria-hidden />
            <span>Plan d’action recommandé</span>
          </div>
          <h2
            className={cn(HEADING, 'text-foreground mt-2 text-2xl sm:text-3xl')}
            id="steps-heading"
          >
            Comment procéder étape par étape
          </h2>

          <div className="mt-8 space-y-8">
            {guide.steps.map((step, idx) => (
              <div
                key={step.title}
                className="border-border/60 bg-muted/10 relative rounded-2xl border p-6 sm:p-8"
              >
                <div className="flex items-center gap-3">
                  <span className="bg-highlight text-highlight-foreground flex size-7 shrink-0 items-center justify-center rounded-full text-xs font-medium">
                    {idx + 1}
                  </span>
                  <h3 className="text-foreground text-lg font-medium">{step.title}</h3>
                </div>
                <p className="text-muted-foreground mt-4 text-base leading-relaxed">{step.body}</p>
              </div>
            ))}
          </div>
        </section>

        {/* Golden rules box */}
        <section
          aria-labelledby="rules-heading"
          className="border-border/60 bg-muted/20 my-16 max-w-3xl rounded-2xl border p-6 sm:p-8"
        >
          <div className="text-foreground flex items-center gap-2 text-sm font-medium">
            <ShieldCheck className="text-foreground size-5" aria-hidden />
            <h2 id="rules-heading">Les règles à retenir</h2>
          </div>
          <ul className="text-muted-foreground mt-6 space-y-3 text-sm sm:text-base">
            {guide.goldenRules.map((rule) => (
              <li key={rule} className="flex items-start gap-3">
                <CheckCircle2 className="text-foreground mt-1 size-4 shrink-0" />
                <span>{rule}</span>
              </li>
            ))}
          </ul>
        </section>

        {/* FAQ Section */}
        <SeoFaqSection items={guide.faq} />

        {/* CTA Banner */}
        <SeoCtaBanner
          subtitle={`« Rattraper ma semaine » (SharpIt Pro) garde tes séances clés et vérifie chaque séance avec ${LANDING_GATE_RULE_COUNT} règles.`}
          title="Une séance saute ? Ton plan se recale."
        />
      </main>

      <SeoFooter />
    </div>
  );
}
