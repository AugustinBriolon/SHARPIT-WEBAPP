import { ABOUT } from '@/content/about';
import { OG_CONTENT_TYPE, OG_SIZE, ogImage } from '@/seo/og-image';

export const alt = ABOUT.h1;
export const size = OG_SIZE;
export const contentType = OG_CONTENT_TYPE;

export default function Image() {
  return ogImage(ABOUT.h1, ABOUT.metaDescription);
}
