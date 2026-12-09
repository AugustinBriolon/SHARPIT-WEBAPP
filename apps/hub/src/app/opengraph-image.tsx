import { OG_CONTENT_TYPE, OG_SIZE, ogImage } from '@/seo/og-image';

export const alt = 'SharpIt, le coach d’endurance qui répare ton plan';
export const size = OG_SIZE;
export const contentType = OG_CONTENT_TYPE;

export default function Image() {
  return ogImage(
    'Le coach d’endurance qui répare ton plan',
    'Triathlon, course, vélo, natation : ta semaine construite vers ta course, relue chaque matin.',
  );
}
