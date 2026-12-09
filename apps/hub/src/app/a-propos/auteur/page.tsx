import type { Metadata } from 'next';
import { AboutView } from '@/components/seo/about-view';
import { AUTHOR, AUTHOR_PATH } from '@/content/author';
import { AUTHOR_TRAIL, authorJsonLd } from '@/seo/home-json-ld';
import { pageMetadata } from '@/seo/page-metadata';

export const metadata: Metadata = pageMetadata({
  path: AUTHOR_PATH,
  title: AUTHOR.metaTitle,
  description: AUTHOR.metaDescription,
});

export default function AuthorPage() {
  return (
    <AboutView
      about={AUTHOR}
      byline={false}
      jsonLd={authorJsonLd()}
      locale="fr"
      trail={AUTHOR_TRAIL}
    />
  );
}
