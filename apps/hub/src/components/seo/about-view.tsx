import { cn } from '@sharpit/app/lib/utils';
import { CONTAINER, HEADING, LEAD } from '@/components/landing/landing-parts';
import { JsonLdScript } from '@/components/seo/json-ld-script';
import {
  SeoBreadcrumbs,
  SeoCtaBanner,
  SeoFooter,
  SeoHeader,
  SeoUpdated,
} from '@/components/seo/seo-shell';
import type { JsonLdCrumb } from '@/seo/json-ld';
import { SEO_UI, type Locale } from '@/seo/locale';

export type AboutContent = {
  updatedAt: string;
  h1: string;
  lead: string;
  facts: readonly { label: string; value: string }[];
  sections: readonly { title: string; body: string }[];
  linksTitle?: string;
  links: readonly { label: string; href: string }[];
};

type Props = {
  about: AboutContent;
  locale: Locale;
  trail: JsonLdCrumb[];
  jsonLd: object;
  byline?: boolean;
};

/** The fact sheet engines read: /a-propos in French, /en in English. */
export function AboutView({ about, locale, trail, jsonLd, byline }: Props) {
  const t = SEO_UI[locale];
  return (
    <div className="bg-background text-foreground min-h-screen" lang={locale}>
      <JsonLdScript data={jsonLd} />
      <SeoHeader locale={locale} />

      <main className={cn(CONTAINER, 'py-8 sm:py-12')}>
        <SeoBreadcrumbs locale={locale} trail={trail} />

        <header className="max-w-3xl">
          <h1 className={cn(HEADING, 'mt-3 text-3xl leading-tight sm:text-5xl')}>{about.h1}</h1>
          <p className={cn(LEAD, 'mt-4 text-base sm:text-xl')}>{about.lead}</p>
          <SeoUpdated byline={byline} date={about.updatedAt} locale={locale} />
        </header>

        <dl className="border-border/60 my-12 max-w-3xl divide-y rounded-2xl border">
          {about.facts.map((fact) => (
            <div key={fact.label} className="grid gap-1 p-4 sm:grid-cols-3 sm:gap-4 sm:p-5">
              <dt className="text-muted-foreground text-sm">{fact.label}</dt>
              <dd className="text-sm font-medium sm:col-span-2">{fact.value}</dd>
            </div>
          ))}
        </dl>

        {about.sections.map((section) => (
          <section key={section.title} className="my-12 max-w-3xl">
            <h2 className={cn(HEADING, 'text-2xl sm:text-3xl')}>{section.title}</h2>
            <p className="text-muted-foreground mt-4 text-base leading-relaxed">{section.body}</p>
          </section>
        ))}

        <section aria-labelledby="links-heading" className="my-12 max-w-3xl">
          <h2 className={cn(HEADING, 'text-2xl sm:text-3xl')} id="links-heading">
            {about.linksTitle ?? t.officialAccounts}
          </h2>
          <ul className="mt-4 space-y-2">
            {about.links.map((link) => (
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

        <SeoCtaBanner locale={locale} />
      </main>

      <SeoFooter locale={locale} />
    </div>
  );
}
