import { findRace } from '@/content/seo-races';
import { OG_CONTENT_TYPE, OG_SIZE, ogImage } from '@/seo/og-image';

export const size = OG_SIZE;
export const contentType = OG_CONTENT_TYPE;

export default async function Image({ params }: { params: Promise<{ course: string }> }) {
  const race = findRace((await params).course);
  return race ? ogImage(race.h1, race.tagline) : ogImage('SharpIt', 'Coach d’endurance par IA');
}
