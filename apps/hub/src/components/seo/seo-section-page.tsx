import type { Metadata } from 'next';
import Link from 'next/link';
import { cn } from '@sharpit/app/lib/utils';
import { CONTAINER, HEADING, LEAD } from '@/components/landing/landing-parts';
import { JsonLdScript } from '@/components/seo/json-ld-script';
import {
  SeoBreadcrumbs,
  SeoCtaBanner,
  SeoFaqSection,
  SeoFooter,
  SeoHeader,
} from '@/components/seo/seo-shell';
import type { SiteSection } from '@/content/site-sections';
import { breadcrumbList, faqPage, jsonLdGraph } from '@/seo/json-ld';
import { SITE_ORIGIN } from '@/seo/site';

export function sectionMetadata(section: SiteSection): Metadata {
  return {
    title: section.metaTitle,
    description: section.metaDescription,
    alternates: { canonical: `${SITE_ORIGIN}${section.path}` },
    robots: { index: true, follow: true },
  };
}

/** An editorial section's index: every page of the section, newest change first. */
export function SeoSectionPage({ section }: { section: SiteSection }) {
  const items = section.items().sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  const trail = [{ label: 'Accueil', href: '/' }, { label: section.label }];
  const jsonLd = jsonLdGraph(
    {
      '@type': 'CollectionPage',
      url: `${SITE_ORIGIN}${section.path}`,
      name: section.h1,
      inLanguage: 'fr',
      hasPart: items.map((item) => ({ '@type': 'WebPage', url: `${SITE_ORIGIN}${item.href}` })),
    },
    breadcrumbList(trail, section.path),
    ...(section.faq ? [faqPage(section.faq)] : []),
  );
  return (
    <div className="bg-background text-foreground min-h-screen">
      <JsonLdScript data={jsonLd} />
      <SeoHeader />
      <main className={cn(CONTAINER, 'py-8 sm:py-12')}>
        <SeoBreadcrumbs trail={trail} />
        <header className="max-w-3xl">
          <h1 className={cn(HEADING, 'mt-3 text-3xl leading-tight sm:text-5xl')}>{section.h1}</h1>
          <p className={cn(LEAD, 'mt-4 text-base sm:text-xl')}>{section.lead}</p>
        </header>
        <ul className="divide-border/60 mt-12 max-w-3xl divide-y">
          {items.map((item) => (
            <li key={item.href} className="py-6 first:pt-0">
              <Link className="group block" href={item.href}>
                <h2 className="text-foreground text-lg font-medium group-hover:underline sm:text-xl">
                  {item.title}
                </h2>
                <p className="text-muted-foreground mt-2 text-base leading-relaxed">
                  {item.description}
                </p>
              </Link>
            </li>
          ))}
        </ul>
        <SeoFaqSection items={section.faq ?? []} />
        <SeoCtaBanner />
      </main>
      <SeoFooter />
    </div>
  );
}
