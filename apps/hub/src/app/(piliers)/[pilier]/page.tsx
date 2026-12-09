import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { cn } from '@sharpit/app/lib/utils';
import { CONTAINER, HEADING, LEAD } from '@/components/landing/landing-parts';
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
import { findPillar, PILLARS, type PillarData } from '@/content/seo-pillars';
import {
  articleNode,
  breadcrumbList,
  faqPage,
  jsonLdGraph,
  mobileApplication,
} from '@/seo/json-ld';
import { SITE_ORIGIN } from '@/seo/site';

type Props = { params: Promise<{ pilier: string }> };

export function generateStaticParams() {
  return Object.keys(PILLARS).map((pilier) => ({ pilier }));
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const pillar = findPillar((await params).pilier);
  if (!pillar) {
    return {};
  }
  return {
    title: `${pillar.metaTitle} · SharpIt`,
    description: pillar.metaDescription,
    alternates: { canonical: `${SITE_ORIGIN}/${pillar.slug}` },
    robots: { index: true, follow: true },
    openGraph: {
      title: pillar.metaTitle,
      description: pillar.metaDescription,
      url: `${SITE_ORIGIN}/${pillar.slug}`,
      siteName: 'SharpIt',
      type: 'article',
    },
  };
}

function ComparisonTable({ pillar }: { pillar: PillarData }) {
  return (
    <section aria-labelledby="compare-heading" className="my-16 max-w-3xl">
      <h2 className={cn(HEADING, 'text-2xl sm:text-3xl')} id="compare-heading">
        Plan fixe ou plan qui se répare
      </h2>
      <div className="mt-6 overflow-x-auto">
        <table className="w-full border-collapse text-left text-[13px] sm:text-base">
          <thead>
            <tr className="border-border/60 text-muted-foreground border-b">
              <th className="py-3 pr-3 font-medium">Situation</th>
              <th className="px-2 py-3 font-medium sm:px-4">Plan fixe</th>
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
  );
}

function Related({ pillar }: { pillar: PillarData }) {
  return (
    <section aria-labelledby="related-heading" className="my-16 max-w-3xl">
      <h2 className={cn(HEADING, 'text-2xl sm:text-3xl')} id="related-heading">
        Pour aller plus loin
      </h2>
      <ul className="mt-6 space-y-3">
        {pillar.related.map((link) => (
          <li key={link.href}>
            <Link className="text-base font-medium underline underline-offset-4" href={link.href}>
              {link.label}
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}

export default async function PillarPage({ params }: Props) {
  const pillar = findPillar((await params).pilier);
  if (!pillar) {
    notFound();
  }
  const path = `/${pillar.slug}`;
  const trail = [{ label: 'Accueil', href: '/' }, { label: pillar.sport }];
  const jsonLd = jsonLdGraph(
    articleNode({
      path,
      headline: pillar.h1,
      description: pillar.metaDescription,
      updatedAt: pillar.updatedAt,
    }),
    mobileApplication(),
    breadcrumbList(trail, path),
    faqPage(pillar.faq),
  );

  return (
    <div className="bg-background text-foreground min-h-screen">
      <JsonLdScript data={jsonLd} />
      <SeoHeader />
      <main className={cn(CONTAINER, 'py-8 sm:py-12')}>
        <SeoBreadcrumbs trail={trail} />
        <header className="max-w-3xl">
          <h1 className={cn(HEADING, 'mt-3 text-3xl leading-tight sm:text-5xl')}>{pillar.h1}</h1>
          <p className={cn(LEAD, 'mt-4 text-base sm:text-xl')}>{pillar.tagline}</p>
          <SeoUpdated date={pillar.updatedAt} />
        </header>

        <DirectAnswerBox directAnswer={pillar.directAnswer} sharpitPunchline={pillar.calloutText} />

        <section aria-labelledby="how-heading" className="my-16 max-w-3xl">
          <h2 className={cn(HEADING, 'text-2xl sm:text-3xl')} id="how-heading">
            Comment SharpIt te coache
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

        <ComparisonTable pillar={pillar} />
        <SeoFaqSection items={pillar.faq} />
        <Related pillar={pillar} />
        <SeoCtaBanner />
      </main>
      <SeoFooter />
    </div>
  );
}
