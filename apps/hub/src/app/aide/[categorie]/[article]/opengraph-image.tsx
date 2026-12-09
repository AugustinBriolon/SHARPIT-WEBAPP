import { findArticle } from '@/help/help-center';
import { OG_CONTENT_TYPE, OG_SIZE, ogImage } from '@/seo/og-image';

export const size = OG_SIZE;
export const contentType = OG_CONTENT_TYPE;

type Params = Promise<{ categorie: string; article: string }>;

export default async function Image({ params }: { params: Params }) {
  const { categorie, article } = await params;
  const ref = findArticle(categorie, article);
  return ref
    ? ogImage(ref.article.title, ref.article.summary)
    : ogImage('Aide SharpIt', 'Coach d’endurance par IA');
}
