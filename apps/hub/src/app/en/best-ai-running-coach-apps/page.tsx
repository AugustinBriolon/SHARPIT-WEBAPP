import { RoundupView } from '@/components/seo/roundup-view';
import { EN_RUNNING_ROUNDUP } from '@/content/en/pages';
import { pageMetadata } from '@/seo/page-metadata';

const path = `/en/${EN_RUNNING_ROUNDUP.slug}`;

export const metadata = pageMetadata({
  path,
  title: `${EN_RUNNING_ROUNDUP.metaTitle} · SharpIt`,
  description: EN_RUNNING_ROUNDUP.metaDescription,
  locale: 'en',
});

export default function EnglishRunningRoundupPage() {
  return (
    <RoundupView
      locale="en"
      path={path}
      roundup={EN_RUNNING_ROUNDUP}
      trail={[{ label: 'Home', href: '/en' }, { label: EN_RUNNING_ROUNDUP.h1 }]}
    />
  );
}
