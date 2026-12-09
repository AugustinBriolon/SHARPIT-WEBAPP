import { EN_ROUNDUP } from '@/content/en/pages';
import { OG_CONTENT_TYPE, OG_SIZE, ogImage } from '@/seo/og-image';

export const alt = EN_ROUNDUP.h1;
export const size = OG_SIZE;
export const contentType = OG_CONTENT_TYPE;

export default function Image() {
  return ogImage(EN_ROUNDUP.h1, EN_ROUNDUP.tagline, 'en');
}
