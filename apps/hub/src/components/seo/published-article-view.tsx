import type { Metadata } from 'next';
import type { PublishedArticle } from '@sharpit/app/lib/content/published-article';
import { cn } from '@sharpit/app/lib/utils';
import { HelpMarkdown } from '@/components/help/help-markdown';
import { CONTAINER, HEADING } from '@/components/landing/landing-parts';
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
import { articleNode, breadcrumbList, faqPage, jsonLdGraph } from '@/seo/json-ld';
import { SITE_ORIGIN } from '@/seo/site';

export function publishedArticleMetadata(article: PublishedArticle): Metadata {
  const url = `${SITE_ORIGIN}/guides/${article.slug}`;
  return {
    title: `${article.metaTitle} · Guide SharpIt`,
    description: article.metaDescription,
    alternates: { canonical: url },
    robots: { index: true, follow: true },
    openGraph: {
      title: article.metaTitle,
      description: article.metaDescription,
      url,
      type: 'article',
    },
  };
}

/** An article the publishing webhook committed, under /guides like the hand-written guides. */
export function PublishedArticleView({ article }: { article: PublishedArticle }) {
  const path = `/guides/${article.slug}`;
  const trail = [
    { label: 'Accueil', href: '/' },
    { label: 'Guides', href: '/guides' },
    { label: article.title },
  ];
  const jsonLd = jsonLdGraph(
    {
      ...articleNode({
        path,
        headline: article.title,
        description: article.metaDescription,
        updatedAt: article.updatedAt,
      }),
      datePublished: article.publishedAt,
      citation: article.sources.map((source) => source.href),
    },
    breadcrumbList(trail, path),
    ...(article.faq.length ? [faqPage(article.faq)] : []),
  );
  return (
    <div className="bg-background text-foreground min-h-screen">
      <JsonLdScript data={jsonLd} />
      <SeoHeader />
      <main className={cn(CONTAINER, 'py-8 sm:py-12')}>
        <SeoBreadcrumbs trail={trail} />
        <article className="max-w-3xl">
          <h1 className={cn(HEADING, 'mt-3 text-3xl leading-tight sm:text-5xl')}>
            {article.title}
          </h1>
          <SeoUpdated date={article.updatedAt} />
          <DirectAnswerBox directAnswer={article.directAnswer} />
          <div className="mt-12">
            <HelpMarkdown markdown={article.body} />
          </div>
        </article>
        <SeoFaqSection items={article.faq} />
        {article.sources.length ? (
          <section aria-labelledby="sources-heading" className="my-12 max-w-3xl">
            <h2 className="text-foreground text-base font-medium" id="sources-heading">
              Sources
            </h2>
            <ul className="text-muted-foreground mt-3 space-y-2 text-sm">
              {article.sources.map((source) => (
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
        ) : null}
        <SeoCtaBanner />
      </main>
      <SeoFooter />
    </div>
  );
}
