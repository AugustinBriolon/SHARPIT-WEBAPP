import { findPillar } from '@/content/seo-pillars';
import { OG_CONTENT_TYPE, OG_SIZE, ogImage } from '@/seo/og-image';

export const size = OG_SIZE;
export const contentType = OG_CONTENT_TYPE;

export default async function Image({ params }: { params: Promise<{ pilier: string }> }) {
  const pillar = findPillar((await params).pilier);
  return pillar
    ? ogImage(pillar.h1, pillar.tagline)
    : ogImage('SharpIt', 'Coach d’endurance par IA');
}
