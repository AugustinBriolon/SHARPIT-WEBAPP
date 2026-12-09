import { EN_COMPETITORS } from '@/content/en/pages';
import { OG_CONTENT_TYPE, OG_SIZE, ogImage } from '@/seo/og-image';

export const size = OG_SIZE;
export const contentType = OG_CONTENT_TYPE;

export default async function Image({ params }: { params: Promise<{ competitor: string }> }) {
  const competitor = EN_COMPETITORS[(await params).competitor];
  return competitor
    ? ogImage(competitor.h1, competitor.tagline, 'en')
    : ogImage('SharpIt', 'AI endurance coach', 'en');
}
