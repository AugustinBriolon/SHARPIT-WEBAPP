import { findTerm } from '@/content/seo-glossary';
import { OG_CONTENT_TYPE, OG_SIZE, ogImage } from '@/seo/og-image';

export const size = OG_SIZE;
export const contentType = OG_CONTENT_TYPE;

export default async function Image({ params }: { params: Promise<{ terme: string }> }) {
  const term = findTerm((await params).terme);
  return term
    ? ogImage(term.term, term.definition)
    : ogImage('Lexique SharpIt', 'Coach d’endurance par IA');
}
