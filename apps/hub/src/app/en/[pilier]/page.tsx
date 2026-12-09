import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { PillarView } from '@/components/seo/pillar-view';
import { EN_PILLARS } from '@/content/en/pages';
import { pageMetadata } from '@/seo/page-metadata';

type Props = { params: Promise<{ pilier: string }> };

export function generateStaticParams() {
  return Object.keys(EN_PILLARS).map((pilier) => ({ pilier }));
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const pillar = EN_PILLARS[(await params).pilier];
  if (!pillar) {
    return {};
  }
  return pageMetadata({
    path: `/en/${pillar.slug}`,
    title: `${pillar.metaTitle} · SharpIt`,
    description: pillar.metaDescription,
    locale: 'en',
  });
}

export default async function EnglishPillarPage({ params }: Props) {
  const pillar = EN_PILLARS[(await params).pilier];
  if (!pillar) {
    notFound();
  }
  return <PillarView locale="en" path={`/en/${pillar.slug}`} pillar={pillar} />;
}
