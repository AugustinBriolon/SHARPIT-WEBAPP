import { RoundupView } from '@/components/seo/roundup-view';
import { EN_ROUNDUP } from '@/content/en/pages';
import { pageMetadata } from '@/seo/page-metadata';

const path = `/en/${EN_ROUNDUP.slug}`;

export const metadata = pageMetadata({
  path,
  title: `${EN_ROUNDUP.metaTitle} · SharpIt`,
  description: EN_ROUNDUP.metaDescription,
  locale: 'en',
});

export default function EnglishRoundupPage() {
  return (
    <RoundupView
      locale="en"
      path={path}
      roundup={EN_ROUNDUP}
      trail={[{ label: 'Home', href: '/en' }, { label: EN_ROUNDUP.h1 }]}
    />
  );
}
