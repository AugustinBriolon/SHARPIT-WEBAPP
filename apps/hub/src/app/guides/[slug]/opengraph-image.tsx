import { findPublishedArticle } from '@/content/published-articles';
import { findGuide } from '@/content/seo-guides';
import { OG_CONTENT_TYPE, OG_SIZE, ogImage } from '@/seo/og-image';

export const size = OG_SIZE;
export const contentType = OG_CONTENT_TYPE;

export default async function Image({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const guide = findGuide(slug);
  const article = guide ? undefined : findPublishedArticle(slug);
  if (article) {
    return ogImage(article.title, article.metaDescription);
  }
  return guide ? ogImage(guide.h1, guide.tagline) : ogImage('SharpIt', 'Coach d’endurance par IA');
}
