import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { AlternativeView } from '@/components/seo/alternative-view';
import { allCompetitorSlugs, findCompetitor } from '@/content/seo-competitors';
import { pageMetadata } from '@/seo/page-metadata';

type Props = { params: Promise<{ competitor: string }> };

export function generateStaticParams() {
  return allCompetitorSlugs().map((competitor) => ({ competitor }));
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const competitor = findCompetitor((await params).competitor);
  if (!competitor) {
    return {};
  }
  return pageMetadata({
    path: `/alternatives/${competitor.slug}`,
    title: `${competitor.metaTitle} · SharpIt`,
    description: competitor.metaDescription,
  });
}

export default async function AlternativePage({ params }: Props) {
  const competitor = findCompetitor((await params).competitor);
  if (!competitor) {
    notFound();
  }
  const trail = [
    { label: 'Accueil', href: '/' },
    { label: 'Alternatives', href: '/alternatives' },
    { label: competitor.name },
  ];
  return (
    <AlternativeView
      competitor={competitor}
      locale="fr"
      path={`/alternatives/${competitor.slug}`}
      trail={trail}
    />
  );
}
