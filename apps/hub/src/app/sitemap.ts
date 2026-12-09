import type { MetadataRoute } from 'next';
import { languageAlternates } from '@/seo/page-metadata';
import { publicPages, SITE_ORIGIN } from '@/seo/site';

/**
 * Dates come from each page's copy (`updatedAt`), never from the build: a made-up date is worse
 * than none. A page with an English twin lists both languages.
 */
export default function sitemap(): MetadataRoute.Sitemap {
  return publicPages().map(({ path, updatedAt }) => {
    const languages = languageAlternates(path);
    return {
      url: path === '/' ? SITE_ORIGIN : `${SITE_ORIGIN}${path}`,
      ...(updatedAt && { lastModified: updatedAt }),
      ...(languages && { alternates: { languages } }),
    };
  });
}
