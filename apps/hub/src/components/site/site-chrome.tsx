import Link from 'next/link';
import { EN_PAGES } from '@/content/en/pages';
import { PILLARS } from '@/content/seo-pillars';
import { SITE_SECTIONS } from '@/content/site-sections';
import {
  LANDING_FOOTER_LINKS,
  LANDING_HERO,
  LANDING_SOCIAL_LINKS,
} from '@sharpit/app/lib/landing/landing-copy';
import { cn } from '@sharpit/app/lib/utils';
import { Brand } from '@/components/landing/landing-parts';
import { SEO_UI, type Locale } from '@/seo/locale';

const PILL =
  'focus-visible:ring-ring inline-flex h-11 items-center rounded-full px-5 text-base font-medium transition-transform duration-200 ease-out hover:scale-[1.04] focus-visible:ring-2 focus-visible:outline-none active:scale-[0.97] motion-reduce:transition-none';

/** The one conversion control: a short ink capsule, or a white one on the ink ground. */
export function DownloadPill({
  onNight = false,
  className,
  label = LANDING_HERO.download.label,
  shortLabel,
}: {
  onNight?: boolean;
  className?: string;
  label?: string;
  /** Said under 640 px, where the full label would wrap inside the capsule. */
  shortLabel?: string;
}) {
  return (
    <a
      href={LANDING_HERO.download.href}
      className={cn(
        PILL,
        'whitespace-nowrap',
        onNight
          ? 'bg-(--landing-night-foreground) text-(--landing-night)'
          : 'bg-primary text-primary-foreground focus-visible:ring-offset-2',
        className,
      )}
    >
      {shortLabel ? (
        <>
          <span className="sm:hidden">{shortLabel}</span>
          <span className="hidden sm:inline">{label}</span>
        </>
      ) : (
        label
      )}
    </a>
  );
}

const NAV_LINK =
  'text-muted-foreground hover:text-foreground text-base font-medium transition-colors duration-150';

/**
 * The site's navigation on every public page: a white capsule floating over the page. The
 * landing lets its hero run under it; every other page asks for the `spacer` that keeps its
 * first line clear of the capsule.
 */
export function SiteNav({ spacer = false, locale = 'fr' }: { spacer?: boolean; locale?: Locale }) {
  const t = SEO_UI[locale];
  return (
    <>
      <header
        className="pointer-events-none fixed inset-x-0 top-4 z-30 flex justify-center px-3 print:hidden"
        data-nav
      >
        <div className="bg-card/85 float-lift pointer-events-auto flex h-14 items-center gap-4 rounded-[32px] pr-2 pl-5 backdrop-blur-xl">
          <Link aria-label={`SharpIt, ${t.home}`} className="mr-2" href={t.homeHref}>
            <Brand />
          </Link>
          {locale === 'fr' ? (
            <Link className={cn(NAV_LINK, 'hidden sm:block')} href="/aide">
              Aide
            </Link>
          ) : null}
          <a className={NAV_LINK} href={LANDING_HERO.signIn.href}>
            {t.signIn}
          </a>
          <DownloadPill className="h-10 px-4" label={t.download} shortLabel={t.downloadShort} />
        </div>
      </header>
      {spacer ? <div className="h-24 print:hidden" aria-hidden /> : null}
    </>
  );
}

const FOOTER_LINK =
  'text-lg font-medium underline-offset-4 transition-opacity duration-150 hover:opacity-60';

/** The site's footer on every public page: the brand, the pages, the social accounts. */
/** The English pages' footer: every English page, the English privacy policy, the way back. */
function EnglishFooterLinks() {
  return (
    <ul className="space-y-4">
      {EN_PAGES.map((page) => (
        <li key={page.path}>
          <Link className={FOOTER_LINK} href={page.path}>
            {page.title}
          </Link>
        </li>
      ))}
      <li>
        <Link className={FOOTER_LINK} href="/privacy/en">
          Privacy
        </Link>
      </li>
      <li>
        <Link className={FOOTER_LINK} href="/" hrefLang="fr">
          Français
        </Link>
      </li>
    </ul>
  );
}

export function SiteFooter({ locale = 'fr' }: { locale?: Locale }) {
  return (
    <footer className="mx-auto flex w-full max-w-[1200px] flex-wrap items-start justify-between gap-10 px-5 py-20 sm:px-8 sm:py-32 print:hidden">
      <Brand />
      <nav
        aria-label={locale === 'en' ? 'Footer' : 'Pied de page'}
        className="flex flex-wrap gap-x-16 gap-y-8"
      >
        {locale === 'en' ? <EnglishFooterLinks /> : <FrenchFooterLinks />}
        <ul className="space-y-4">
          {LANDING_SOCIAL_LINKS.map((link) => (
            <li key={link.href}>
              <a className={FOOTER_LINK} href={link.href} rel="noopener noreferrer" target="_blank">
                {link.label}
              </a>
            </li>
          ))}
        </ul>
      </nav>
    </footer>
  );
}

function FrenchFooterLinks() {
  return (
    <>
      <ul className="space-y-4">
        {LANDING_FOOTER_LINKS.map((link) => (
          <li key={link.href}>
            <Link className={FOOTER_LINK} href={link.href}>
              {link.label}
            </Link>
          </li>
        ))}
        <li>
          <Link className={FOOTER_LINK} href="/en" hrefLang="en">
            English
          </Link>
        </li>
      </ul>
      <ul className="space-y-4">
        {Object.values(PILLARS).map((pillar) => (
          <li key={pillar.slug}>
            <Link className={FOOTER_LINK} href={`/${pillar.slug}`}>
              {pillar.navLabel ?? `Coach ${pillar.sport.toLowerCase()}`}
            </Link>
          </li>
        ))}
      </ul>
      <ul className="space-y-4">
        {SITE_SECTIONS.map((section) => (
          <li key={section.path}>
            <Link className={FOOTER_LINK} href={section.path}>
              {section.label}
            </Link>
          </li>
        ))}
      </ul>
    </>
  );
}
