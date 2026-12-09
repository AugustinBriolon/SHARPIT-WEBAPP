import type { Metadata } from 'next';
import { AboutView } from '@/components/seo/about-view';
import { ABOUT, ABOUT_PATH } from '@/content/about';
import { aboutJsonLd } from '@/seo/home-json-ld';
import { pageMetadata } from '@/seo/page-metadata';

export const metadata: Metadata = pageMetadata({
  path: ABOUT_PATH,
  title: ABOUT.metaTitle,
  description: ABOUT.metaDescription,
});

export default function AboutPage() {
  return (
    <AboutView
      about={ABOUT}
      jsonLd={aboutJsonLd()}
      locale="fr"
      trail={[{ label: 'Accueil', href: '/' }, { label: 'À propos' }]}
    />
  );
}
