import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { RoundupView } from '@/components/seo/roundup-view';
import { allRoundupSlugs, findRoundup } from '@/content/seo-roundups';
import { pageMetadata } from '@/seo/page-metadata';

type Props = { params: Promise<{ slug: string }> };

export function generateStaticParams() {
  return allRoundupSlugs().map((slug) => ({ slug }));
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const roundup = findRoundup((await params).slug);
  if (!roundup) {
    return {};
  }
  return pageMetadata({
    path: `/comparatifs/${roundup.slug}`,
    title: `${roundup.metaTitle} · SharpIt`,
    description: roundup.metaDescription,
  });
}

export default async function RoundupPage({ params }: Props) {
  const roundup = findRoundup((await params).slug);
  if (!roundup) {
    notFound();
  }
  const trail = [
    { label: 'Accueil', href: '/' },
    { label: 'Comparatifs', href: '/comparatifs' },
    { label: roundup.h1 },
  ];
  return (
    <RoundupView
      locale="fr"
      path={`/comparatifs/${roundup.slug}`}
      roundup={roundup}
      trail={trail}
    />
  );
}
