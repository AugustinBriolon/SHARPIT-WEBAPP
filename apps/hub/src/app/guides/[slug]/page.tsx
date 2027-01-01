import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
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
          <h1 className={cn(HEADING, 'text-3xl leading-tight sm:text-5xl')}>{guide.h1}</h1>
          <p className={cn(LEAD, 'mt-4 text-base sm:text-xl')}>{guide.tagline}</p>
          <SeoUpdated date={guide.updatedAt} />
        </header>

        {/* 100-word direct answer (GEO / AI citation optimized) */}
        <DirectAnswerBox directAnswer={guide.directAnswer} sharpitPunchline={guide.calloutText} />

        <section aria-labelledby="steps-heading" className="my-16 max-w-3xl">
          <h2 className={cn(HEADING, 'text-foreground text-2xl sm:text-3xl')} id="steps-heading">
            {guide.stepsTitle}
          </h2>
          <div className="divide-border mt-6 divide-y">
            {guide.steps.map((step) => (
              <div key={step.title} className="py-6">
                <h3 className="text-foreground text-lg font-medium">{step.title}</h3>
                <p className="text-muted-foreground mt-2 text-base leading-relaxed">{step.body}</p>
              </div>
            ))}
          </div>
        </section>

        <section aria-labelledby="rules-heading" className="my-16 max-w-3xl">
          <h2 className={cn(HEADING, 'text-foreground text-2xl sm:text-3xl')} id="rules-heading">
            Les règles à retenir
          </h2>
          <ul className="text-muted-foreground marker:text-foreground/40 mt-6 list-disc space-y-2 ps-5 text-base">
            {guide.goldenRules.map((rule) => (
              <li key={rule}>{rule}</li>
            ))}
          </ul>
        </section>

        {guide.related ? (
          <nav aria-labelledby="related-heading" className="my-16 max-w-3xl">
            <h2 className="text-foreground text-base font-medium" id="related-heading">
              Voir aussi
            </h2>
            <ul className="mt-3 space-y-2">
              {guide.related.map((link) => (
                <li key={link.href}>
                  <Link className="underline underline-offset-4" href={link.href}>
                    {link.label}
                  </Link>
                </li>
              ))}
            </ul>
          </nav>
        ) : null}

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
