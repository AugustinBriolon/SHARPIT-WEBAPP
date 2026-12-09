import { AUTHOR } from '@/content/author';
import { OG_CONTENT_TYPE, OG_SIZE, ogImage } from '@/seo/og-image';

export const alt = AUTHOR.metaTitle;
export const size = OG_SIZE;
export const contentType = OG_CONTENT_TYPE;

export default function Image() {
  return ogImage(AUTHOR.metaTitle, AUTHOR.metaDescription);
}
