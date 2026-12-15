import type { Metadata } from 'next';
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
import { HrZonesCalculator } from '@/components/tools/hr-zones-calculator';
import { RacePredictor } from '@/components/tools/race-predictor';
import { VmaCalculator } from '@/components/tools/vma-calculator';
import { VmaPaceTable } from '@/components/tools/vma-pace-table';
import { findTool, TOOLS } from '@/content/seo-tools';
import { articleNode, breadcrumbList, faqPage, jsonLdGraph } from '@/seo/json-ld';
import { SITE_ORIGIN } from '@/seo/site';

type Props = { params: Promise<{ outil: string }> };

const WIDGETS = {
  vma: VmaCalculator,
  'hr-zones': HrZonesCalculator,
  race: RacePredictor,
} as const;

export function generateStaticParams() {
  return Object.keys(TOOLS).map((outil) => ({ outil }));
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const tool = findTool((await params).outil);
  if (!tool) {
    return {};
  }
  return {
    title: `${tool.metaTitle} · SharpIt`,
    description: tool.metaDescription,
    alternates: { canonical: `${SITE_ORIGIN}/outils/${tool.slug}` },
    robots: { index: true, follow: true },
  };
}

export default async function ToolPage({ params }: Props) {
  const tool = findTool((await params).outil);
  if (!tool) {
    notFound();
  }
  const path = `/outils/${tool.slug}`;
  const trail = [
    { label: 'Accueil', href: '/' },
    { label: 'Outils', href: '/outils' },
    { label: tool.h1 },
  ];
  const Widget = WIDGETS[tool.widget];
  const jsonLd = jsonLdGraph(
    articleNode({
      path,
      headline: tool.h1,
      description: tool.metaDescription,
      updatedAt: tool.updatedAt,
    }),
    {
      '@type': 'WebApplication',
      name: tool.h1,
      url: `${SITE_ORIGIN}${path}`,
      applicationCategory: 'HealthApplication',
      operatingSystem: 'Web',
      isAccessibleForFree: true,
    },
    breadcrumbList(trail, path),
    faqPage(tool.faq),
  );

  return (
    <div className="bg-background text-foreground min-h-screen">
      <JsonLdScript data={jsonLd} />
      <SeoHeader />
      <main className={cn(CONTAINER, 'py-8 sm:py-12')}>
        <SeoBreadcrumbs trail={trail} />
        <header className="max-w-3xl">
          <h1 className={cn(HEADING, 'mt-3 text-3xl leading-tight sm:text-5xl')}>{tool.h1}</h1>
          <p className={cn(LEAD, 'mt-4 text-base sm:text-xl')}>{tool.tagline}</p>
          <SeoUpdated date={tool.updatedAt} />
        </header>

        <Widget />

        <DirectAnswerBox directAnswer={tool.directAnswer} />

        {tool.widget === 'vma' ? <VmaPaceTable /> : null}

        <section aria-labelledby="explain-heading" className="my-16 max-w-3xl">
          <h2 className={cn(HEADING, 'text-2xl sm:text-3xl')} id="explain-heading">
            Bien utiliser le résultat
          </h2>
          <div className="mt-8 space-y-8">
            {tool.blocks.map((block) => (
              <div key={block.title}>
                <h3 className="text-foreground text-lg font-medium">{block.title}</h3>
                <p className="text-muted-foreground mt-2 text-base leading-relaxed">{block.body}</p>
              </div>
            ))}
          </div>
        </section>

        <SeoFaqSection items={tool.faq} />

        <section aria-labelledby="sources-heading" className="my-12 max-w-3xl">
          <h2 className="text-foreground text-base font-medium" id="sources-heading">
            Sources
          </h2>
          <ul className="text-muted-foreground mt-3 space-y-2 text-sm">
            {tool.sources.map((source) => (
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
          <p className="text-muted-foreground mt-4 text-sm">
            Ces calculs sont des estimations pour régler ton entraînement, pas un avis médical.
          </p>
        </section>

        <SeoCtaBanner
          subtitle="SharpIt relit tes allures et tes zones chaque matin avec ce que ta montre mesure."
          title="Des zones qui suivent ta forme du jour"
        />
      </main>
      <SeoFooter />
    </div>
  );
}
