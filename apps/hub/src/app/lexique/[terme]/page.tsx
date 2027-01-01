import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { cn } from '@sharpit/app/lib/utils';
import { CONTAINER, HEADING, LEAD } from '@/components/landing/landing-parts';
import { HelpMarkdown } from '@/components/help/help-markdown';
import { JsonLdScript } from '@/components/seo/json-ld-script';
import {
  SeoBreadcrumbs,
  SeoCtaBanner,
  SeoFaqSection,
  SeoFooter,
  SeoHeader,
  SeoSources,
  SeoUpdated,
} from '@/components/seo/seo-shell';
import { EasyPaceCalculator } from '@/components/tools/easy-pace-calculator';
import { findTerm, GLOSSARY } from '@/content/seo-glossary';
import { breadcrumbList, faqPage, jsonLdGraph } from '@/seo/json-ld';
import { SITE_ORIGIN } from '@/seo/site';

type Props = { params: Promise<{ terme: string }> };

export function generateStaticParams() {
  return Object.keys(GLOSSARY).map((terme) => ({ terme }));
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const term = findTerm((await params).terme);
  if (!term) {
    return {};
  }
  return {
    title: `${term.metaTitle ?? `${term.term} : définition`} · Lexique SharpIt`,
    description: term.metaDescription ?? term.definition,
    alternates: { canonical: `${SITE_ORIGIN}/lexique/${term.slug}` },
    robots: { index: true, follow: true },
  };
}

export default async function TermPage({ params }: Props) {
  const term = findTerm((await params).terme);
  if (!term) {
    notFound();
  }
  const path = `/lexique/${term.slug}`;
  const trail = [
    { label: 'Accueil', href: '/' },
    { label: 'Lexique', href: '/lexique' },
    { label: term.term },
  ];
  const jsonLd = jsonLdGraph(
    {
      '@type': 'DefinedTerm',
      '@id': `${SITE_ORIGIN}${path}#term`,
      name: term.term,
      description: term.definition,
      url: `${SITE_ORIGIN}${path}`,
      inDefinedTermSet: {
        '@type': 'DefinedTermSet',
        name: 'Lexique SharpIt',
        url: `${SITE_ORIGIN}/lexique`,
      },
    },
    breadcrumbList(trail, path),
    ...(term.faq ? [faqPage(term.faq)] : []),
  );
  return (
    <div className="bg-background text-foreground min-h-screen">
      <JsonLdScript data={jsonLd} />
      <SeoHeader />
      <main className={cn(CONTAINER, 'py-8 sm:py-12')}>
        <SeoBreadcrumbs trail={trail} />
        <article className="max-w-3xl">
          <h1 className={cn(HEADING, 'mt-3 text-3xl leading-tight sm:text-5xl')}>{term.term}</h1>
          <p className={cn(LEAD, 'mt-4 text-base sm:text-xl')}>{term.definition}</p>
          <SeoUpdated date={term.updatedAt} />
          <div className="mt-10 space-y-4">
            {term.body.map((paragraph) => (
              <p key={paragraph} className="text-foreground text-base leading-relaxed">
                {paragraph}
              </p>
            ))}
          </div>
          {term.widget === 'easy-pace' ? <EasyPaceCalculator /> : null}
          {term.details ? (
            <div className="mt-12">
              <HelpMarkdown markdown={term.details} />
            </div>
          ) : null}
          <h2 className="text-foreground mt-12 text-base font-medium">Voir aussi</h2>
          <ul className="mt-3 space-y-2">
            {term.related.map((link) => (
              <li key={link.href}>
                <Link className="underline underline-offset-4" href={link.href}>
                  {link.label}
                </Link>
              </li>
            ))}
          </ul>
        </article>
        <SeoFaqSection items={term.faq ?? []} />
        <SeoSources sources={term.sources ?? []} />
        <SeoCtaBanner />
      </main>
      <SeoFooter />
    </div>
  );
}
