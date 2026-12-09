import { findPlan } from '@/content/seo-plans';
import { OG_CONTENT_TYPE, OG_SIZE, ogImage } from '@/seo/og-image';

export const size = OG_SIZE;
export const contentType = OG_CONTENT_TYPE;

export default async function Image({ params }: { params: Promise<{ plan: string }> }) {
  const plan = findPlan((await params).plan);
  return plan
    ? ogImage(plan.h1, plan.tagline)
    : ogImage('Plans SharpIt', 'Coach d’endurance par IA');
}
