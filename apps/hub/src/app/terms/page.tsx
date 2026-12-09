import { Suspense } from 'react';
import type { Metadata } from 'next';
import { LegalDocumentPage } from '@/components/privacy/legal-document-page';
import { SITE_ORIGIN } from '@/seo/site';

export const metadata: Metadata = {
  title: "Conditions d'utilisation — SharpIt",
  description:
    "Conditions d'utilisation de SharpIt, l'application de coach d'endurance pour iPhone.",
  alternates: {
    canonical: `${SITE_ORIGIN}/terms`,
  },
};

export default function TermsPage() {
  return (
    <Suspense
      fallback={
        <div className="bg-background text-muted-foreground flex min-h-dvh items-center justify-center text-sm">
          Chargement…
        </div>
      }
    >
      <LegalDocumentPage page="terms" />
    </Suspense>
  );
}
