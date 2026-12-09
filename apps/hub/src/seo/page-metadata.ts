import type { Metadata } from 'next';
import { EN_PAGES } from '@/content/en/pages';
import type { Locale } from './locale';
import { SITE_ORIGIN } from './site';

const url = (path: string) => (path === '/' ? SITE_ORIGIN : `${SITE_ORIGIN}${path}`);

/** The French and English URLs of a page that exists in both languages, for hreflang. */
export function languageAlternates(path: string): Record<string, string> | undefined {
  const pair = EN_PAGES.find((page) => page.path === path || page.frPath === path);
  return pair && { fr: url(pair.frPath), en: url(pair.path), 'x-default': url(pair.frPath) };
}

type PageInput = { path: string; title: string; description: string; locale?: Locale };

/** Canonical, hreflang pair when there is one, and Open Graph in the page's language. */
export function pageMetadata({ path, title, description, locale = 'fr' }: PageInput): Metadata {
  return {
    title,
    description,
    alternates: { canonical: url(path), languages: languageAlternates(path) },
    robots: { index: true, follow: true },
    openGraph: {
      title,
      description,
      url: url(path),
      siteName: 'SharpIt',
      type: 'article',
      locale: locale === 'en' ? 'en_GB' : 'fr_FR',
    },
  };
}
