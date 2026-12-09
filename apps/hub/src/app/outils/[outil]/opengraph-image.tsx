import { findTool } from '@/content/seo-tools';
import { OG_CONTENT_TYPE, OG_SIZE, ogImage } from '@/seo/og-image';

export const size = OG_SIZE;
export const contentType = OG_CONTENT_TYPE;

export default async function Image({ params }: { params: Promise<{ outil: string }> }) {
  const tool = findTool((await params).outil);
  return tool ? ogImage(tool.h1, tool.tagline) : ogImage('SharpIt', 'Coach d’endurance par IA');
}
