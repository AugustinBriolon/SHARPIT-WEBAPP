import { Suspense } from 'react';
import type { Metadata } from 'next';
import { LegalDocumentPage } from '@/components/privacy/legal-document-page';
import { SITE_ORIGIN } from '@/seo/site';

export const metadata: Metadata = {
  title: 'Confidentialité — SharpIt',
  description:
    'Politique de confidentialité de SharpIt : quelles données, pourquoi, où elles sont gardées et comment les supprimer.',
  alternates: {
    canonical: `${SITE_ORIGIN}/privacy`,
    languages: {
      fr: `${SITE_ORIGIN}/privacy`,
      en: `${SITE_ORIGIN}/privacy/en`,
      'x-default': `${SITE_ORIGIN}/privacy`,
    },
  },
};

export default function PrivacyPage() {
  return (
    <Suspense
      fallback={
        <div className="bg-background text-muted-foreground flex min-h-dvh items-center justify-center text-sm">
          Chargement…
        </div>
      }
    >
      <LegalDocumentPage page="privacy" />
    </Suspense>
  );
}
