import type { Metadata } from 'next';
import { AboutView } from '@/components/seo/about-view';
import { EN_ABOUT } from '@/content/en/pages';
import { jsonLdGraph, mobileApplication } from '@/seo/json-ld';
import { pageMetadata } from '@/seo/page-metadata';
import { SITE_ORIGIN } from '@/seo/site';

export const metadata: Metadata = pageMetadata({
  path: EN_ABOUT.path,
  title: EN_ABOUT.metaTitle,
  description: EN_ABOUT.metaDescription,
  locale: 'en',
});

const jsonLd = jsonLdGraph(
  {
    '@type': 'AboutPage',
    url: `${SITE_ORIGIN}${EN_ABOUT.path}`,
    name: EN_ABOUT.metaTitle,
    inLanguage: 'en',
    dateModified: EN_ABOUT.updatedAt,
    mainEntity: { '@id': `${SITE_ORIGIN}/#organization` },
  },
  mobileApplication(),
);

/** sharpit.app/en: the English fact sheet, and the English pages' home. */
export default function EnglishHomePage() {
  return <AboutView about={EN_ABOUT} jsonLd={jsonLd} locale="en" trail={[{ label: 'Home' }]} />;
}
