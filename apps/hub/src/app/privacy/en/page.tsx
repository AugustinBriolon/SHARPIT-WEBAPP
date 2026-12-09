import { Suspense } from 'react';
import type { Metadata } from 'next';
import { LegalDocumentPage } from '@/components/privacy/legal-document-page';
import { SITE_ORIGIN } from '@/seo/site';

export const metadata: Metadata = {
  title: 'Privacy — SharpIt',
  description: 'SharpIt privacy policy: what data, why, where it is kept and how to delete it.',
  alternates: {
    canonical: `${SITE_ORIGIN}/privacy/en`,
    languages: {
      fr: `${SITE_ORIGIN}/privacy`,
      en: `${SITE_ORIGIN}/privacy/en`,
      'x-default': `${SITE_ORIGIN}/privacy`,
    },
  },
};

export default function PrivacyEnglishPage() {
  return (
    <Suspense
      fallback={
        <div className="bg-background text-muted-foreground flex min-h-dvh items-center justify-center text-sm">
          Loading…
        </div>
      }
    >
      <LegalDocumentPage page="privacy-en" />
    </Suspense>
  );
}
