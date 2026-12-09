import { sectionMetadata, SeoSectionPage } from '@/components/seo/seo-section-page';
import { findSection } from '@/content/site-sections';

const section = findSection('/alternatives');

export const metadata = sectionMetadata(section);

export default function SectionPage() {
  return <SeoSectionPage section={section} />;
}
