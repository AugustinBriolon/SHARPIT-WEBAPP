import type { MetadataRoute } from 'next';
import { publicPages, SITE_ORIGIN } from '@/seo/site';

/** Dates come from each page's copy (`updatedAt`), never from the build: a made-up date is worse than none. */
export default function sitemap(): MetadataRoute.Sitemap {
  return publicPages().map(({ path, updatedAt }) => ({
    url: path === '/' ? SITE_ORIGIN : `${SITE_ORIGIN}${path}`,
    ...(updatedAt && { lastModified: updatedAt }),
  }));
}
