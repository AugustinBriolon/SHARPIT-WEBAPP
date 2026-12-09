import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { PillarView } from '@/components/seo/pillar-view';
import { findPillar, PILLARS } from '@/content/seo-pillars';
import { pageMetadata } from '@/seo/page-metadata';

type Props = { params: Promise<{ pilier: string }> };

export function generateStaticParams() {
  return Object.keys(PILLARS).map((pilier) => ({ pilier }));
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const pillar = findPillar((await params).pilier);
  if (!pillar) {
    return {};
  }
  return pageMetadata({
    path: `/${pillar.slug}`,
    title: `${pillar.metaTitle} · SharpIt`,
    description: pillar.metaDescription,
  });
}

export default async function PillarPage({ params }: Props) {
  const pillar = findPillar((await params).pilier);
  if (!pillar) {
    notFound();
  }
  return <PillarView locale="fr" path={`/${pillar.slug}`} pillar={pillar} />;
}
