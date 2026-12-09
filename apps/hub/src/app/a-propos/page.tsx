import type { Metadata } from 'next';
import { cn } from '@sharpit/app/lib/utils';
import { CONTAINER, HEADING, LEAD } from '@/components/landing/landing-parts';
import {
  SeoBreadcrumbs,
  SeoCtaBanner,
  SeoFooter,
  SeoHeader,
  SeoUpdated,
} from '@/components/seo/seo-shell';
import { JsonLdScript } from '@/components/seo/json-ld-script';
import { ABOUT, ABOUT_PATH } from '@/content/about';
import { aboutJsonLd } from '@/seo/home-json-ld';
import { SITE_ORIGIN } from '@/seo/site';

export const metadata: Metadata = {
  title: ABOUT.metaTitle,
  description: ABOUT.metaDescription,
  alternates: { canonical: `${SITE_ORIGIN}${ABOUT_PATH}` },
  robots: { index: true, follow: true },
};

export default function AboutPage() {
  return (
    <div className="bg-background text-foreground min-h-screen">
      <JsonLdScript data={aboutJsonLd()} />
      <SeoHeader />

      <main className={cn(CONTAINER, 'py-8 sm:py-12')}>
        <SeoBreadcrumbs trail={[{ label: 'Accueil', href: '/' }, { label: 'À propos' }]} />

        <header className="max-w-3xl">
          <h1 className={cn(HEADING, 'mt-3 text-3xl leading-tight sm:text-5xl')}>{ABOUT.h1}</h1>
          <p className={cn(LEAD, 'mt-4 text-base sm:text-xl')}>{ABOUT.lead}</p>
          <SeoUpdated date={ABOUT.updatedAt} />
        </header>

        <dl className="border-border/60 my-12 max-w-3xl divide-y rounded-2xl border">
          {ABOUT.facts.map((fact) => (
            <div key={fact.label} className="grid gap-1 p-4 sm:grid-cols-3 sm:gap-4 sm:p-5">
              <dt className="text-muted-foreground text-sm">{fact.label}</dt>
              <dd className="text-sm font-medium sm:col-span-2">{fact.value}</dd>
            </div>
          ))}
        </dl>

        {ABOUT.sections.map((section) => (
          <section key={section.title} className="my-12 max-w-3xl">
            <h2 className={cn(HEADING, 'text-2xl sm:text-3xl')}>{section.title}</h2>
            <p className="text-muted-foreground mt-4 text-base leading-relaxed">{section.body}</p>
          </section>
        ))}

        <section aria-labelledby="links-heading" className="my-12 max-w-3xl">
          <h2 className={cn(HEADING, 'text-2xl sm:text-3xl')} id="links-heading">
            Comptes officiels
          </h2>
          <ul className="mt-4 space-y-2">
            {ABOUT.links.map((link) => (
              <li key={link.href}>
                <a
                  className="text-base font-medium underline underline-offset-4"
                  href={link.href}
                  rel="noopener noreferrer"
                >
                  {link.label}
                </a>
              </li>
            ))}
          </ul>
        </section>

        <SeoCtaBanner />
      </main>

      <SeoFooter />
    </div>
  );
}
