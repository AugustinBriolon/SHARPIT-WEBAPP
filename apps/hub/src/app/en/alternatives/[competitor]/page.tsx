import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { AlternativeView } from '@/components/seo/alternative-view';
import { EN_COMPETITORS } from '@/content/en/pages';
import { pageMetadata } from '@/seo/page-metadata';

type Props = { params: Promise<{ competitor: string }> };

export function generateStaticParams() {
  return Object.keys(EN_COMPETITORS).map((competitor) => ({ competitor }));
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const competitor = EN_COMPETITORS[(await params).competitor];
  if (!competitor) {
    return {};
  }
  return pageMetadata({
    path: `/en/alternatives/${competitor.slug}`,
    title: `${competitor.metaTitle} · SharpIt`,
    description: competitor.metaDescription,
    locale: 'en',
  });
}

export default async function EnglishAlternativePage({ params }: Props) {
  const competitor = EN_COMPETITORS[(await params).competitor];
  if (!competitor) {
    notFound();
  }
  const trail = [{ label: 'Home', href: '/en' }, { label: `${competitor.name} alternative` }];
  return (
    <AlternativeView
      competitor={competitor}
      locale="en"
      path={`/en/alternatives/${competitor.slug}`}
      trail={trail}
    />
  );
}
