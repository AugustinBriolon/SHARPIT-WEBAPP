import { findRoundup } from '@/content/seo-roundups';
import { OG_CONTENT_TYPE, OG_SIZE, ogImage } from '@/seo/og-image';

export const size = OG_SIZE;
export const contentType = OG_CONTENT_TYPE;

export default async function Image({ params }: { params: Promise<{ slug: string }> }) {
  const roundup = findRoundup((await params).slug);
  return roundup
    ? ogImage(roundup.h1, roundup.tagline)
    : ogImage('SharpIt', 'Coach d’endurance par IA');
}
