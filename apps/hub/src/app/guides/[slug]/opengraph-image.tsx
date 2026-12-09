import { findGuide } from '@/content/seo-guides';
import { OG_CONTENT_TYPE, OG_SIZE, ogImage } from '@/seo/og-image';

export const size = OG_SIZE;
export const contentType = OG_CONTENT_TYPE;

export default async function Image({ params }: { params: Promise<{ slug: string }> }) {
  const guide = findGuide((await params).slug);
  return guide ? ogImage(guide.h1, guide.tagline) : ogImage('SharpIt', 'Coach d’endurance par IA');
}
