import Link from 'next/link';
import { SiteFooter, SiteNav } from '@/components/site/site-chrome';

export function LegalPageShell({
  title,
  version,
  lastUpdatedLabel,
  lang = 'fr',
  translation,
  children,
}: {
  title: string;
  version: string;
  lastUpdatedLabel: string;
  lang?: 'fr' | 'en';
  translation?: { href: string; label: string };
  children: React.ReactNode;
}) {
  return (
    <div className="bg-background text-foreground min-h-dvh" lang={lang}>
      <SiteNav locale={lang} spacer />
      <div className="mx-auto flex w-full max-w-2xl flex-col gap-8 px-6 py-10 sm:py-14">
        <header className="space-y-3">
          <h1 className="text-page-title">{title}</h1>
          <p className="text-muted-foreground text-sm">
            {lang === 'en'
              ? `Version ${version} · updated ${lastUpdatedLabel}`
              : `Version ${version} · mise à jour ${lastUpdatedLabel}`}
          </p>
          {translation ? (
            <p className="text-sm">
              <Link className="underline underline-offset-4" href={translation.href}>
                {translation.label}
              </Link>
            </p>
          ) : null}
        </header>
        <div>{children}</div>
      </div>
      <SiteFooter locale={lang} />
    </div>
  );
}
