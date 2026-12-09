import { EN_PILLARS } from '@/content/en/pages';
import { OG_CONTENT_TYPE, OG_SIZE, ogImage } from '@/seo/og-image';

export const size = OG_SIZE;
export const contentType = OG_CONTENT_TYPE;

export default async function Image({ params }: { params: Promise<{ pilier: string }> }) {
  const pillar = EN_PILLARS[(await params).pilier];
  return pillar
    ? ogImage(pillar.h1, pillar.tagline, 'en')
    : ogImage('SharpIt', 'AI endurance coach', 'en');
}
