import type { Metadata } from 'next';
import { Landing } from '@/components/landing/landing';
import { homeJsonLd } from '@/seo/home-json-ld';

export const metadata: Metadata = {
  title: 'SharpIt · Coach triathlon et endurance par IA',
  description:
    'Un plan qui se répare, une décision chaque matin. SharpIt construit ta semaine vers ta course, la relit chaque matin et l’ajuste avec toi, raisons à l’appui.',
  alternates: { canonical: 'https://sharpit.app' },
  robots: { index: true, follow: true },
};

export default function HomePage() {
  return (
    <>
      <script
        dangerouslySetInnerHTML={{ __html: JSON.stringify(homeJsonLd()) }}
        type="application/ld+json"
      />
      <Landing />
    </>
  );
}
