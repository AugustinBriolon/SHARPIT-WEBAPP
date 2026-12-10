import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { cn } from '@sharpit/app/lib/utils';
import { CONTAINER, DATA, HEADING, LEAD } from '@/components/landing/landing-parts';
import { DirectAnswerBox } from '@/components/seo/direct-answer-box';
import { JsonLdScript } from '@/components/seo/json-ld-script';
import {
  SeoBreadcrumbs,
  SeoCtaBanner,
  SeoFaqSection,
  SeoFooter,
  SeoHeader,
  SeoUpdated,
} from '@/components/seo/seo-shell';
import { findRace, RACES, type RaceData } from '@/content/seo-races';
import { articleNode, breadcrumbList, faqPage, jsonLdGraph, sportsEventNode } from '@/seo/json-ld';
import { pageMetadata } from '@/seo/page-metadata';
import { frenchDay, raceMilestones } from '@/tools/race-calendar';

type Props = { params: Promise<{ course: string }> };

export function generateStaticParams() {
  return Object.keys(RACES).map((course) => ({ course }));
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const race = findRace((await params).course);
  if (!race) {
    return {};
  }
  return pageMetadata({
    path: `/courses/${race.slug}`,
    title: `${race.metaTitle} · SharpIt`,
    description: race.metaDescription,
  });
}

function Facts({ race }: { race: RaceData }) {
  const milestones = raceMilestones(race.raceDay, race.buildWeeks);
  const rows = [
    ['Date', frenchDay(race.raceDay)],
    ['Lieu', `${race.city}, ${race.country}`],
    ['Format', race.format],
    ['Distances', race.distances],
    ['Natation', race.course.swim],
    ['Vélo', race.course.bike],
    ['Course à pied', race.course.run],
    ['Inscriptions', race.registration],
    [`Début de la préparation (${race.buildWeeks} semaines)`, frenchDay(milestones.start)],
    ['Dernière grosse sortie', frenchDay(milestones.lastLongSession)],
    ['Début de l’affûtage', frenchDay(milestones.taper)],
  ];
  return (
    <section aria-labelledby="facts-heading" className="my-12 max-w-3xl">
      <h2 className={cn(HEADING, 'text-2xl sm:text-3xl')} id="facts-heading">
        La course et ton calendrier
      </h2>
      <dl className="border-border mt-6 divide-y rounded-2xl border">
        {rows.map(([label, value]) => (
          <div key={label} className="grid gap-1 p-4 sm:grid-cols-3 sm:gap-4">
            <dt className="text-muted-foreground text-sm">{label}</dt>
            <dd className={cn(DATA, 'text-foreground text-sm sm:col-span-2')}>{value}</dd>
          </div>
        ))}
      </dl>
      <p className="text-muted-foreground mt-3 text-sm">
        Date, parcours et inscriptions relevés le {frenchDay(race.source.readOn)} sur la{' '}
        <a
          className="underline underline-offset-4"
          href={race.source.href}
          rel="noopener noreferrer"
        >
          {race.source.label.toLowerCase()}
        </a>
        . Seul l’organisateur fait foi.
      </p>
    </section>
  );
}

export default async function RacePage({ params }: Props) {
  const race = findRace((await params).course);
  if (!race) {
    notFound();
  }
  const path = `/courses/${race.slug}`;
  const trail = [
    { label: 'Accueil', href: '/' },
    { label: 'Courses', href: '/courses' },
    { label: race.name },
  ];
  const jsonLd = jsonLdGraph(
    {
      ...articleNode({
        path,
        headline: race.h1,
        description: race.metaDescription,
        updatedAt: race.updatedAt,
      }),
      // The page is about the event; it never claims to organise it.
      about: sportsEventNode({
        path,
        name: race.name,
        description: race.metaDescription,
        raceDay: race.raceDay,
        sport: 'Triathlon',
        city: race.city,
        country: race.country,
        officialUrl: race.source.href,
        organizer: race.organizer,
      }),
    },
    breadcrumbList(trail, path),
    faqPage(race.faq),
  );

  return (
    <div className="bg-background text-foreground min-h-screen">
      <JsonLdScript data={jsonLd} />
      <SeoHeader />
      <main className={cn(CONTAINER, 'py-8 sm:py-12')}>
        <SeoBreadcrumbs trail={trail} />
        <header className="max-w-3xl">
          <h1 className={cn(HEADING, 'mt-3 text-3xl leading-tight sm:text-5xl')}>{race.h1}</h1>
          <p className={cn(LEAD, 'mt-4 text-base sm:text-xl')}>{race.tagline}</p>
          <SeoUpdated date={race.updatedAt} />
        </header>
        <DirectAnswerBox directAnswer={race.directAnswer} />
        <Facts race={race} />
        <section aria-labelledby="prep-heading" className="my-16 max-w-3xl">
          <h2 className={cn(HEADING, 'text-2xl sm:text-3xl')} id="prep-heading">
            Préparer ce parcours
          </h2>
          <div className="mt-8 space-y-8">
            {race.blocks.map((block) => (
              <div key={block.title}>
                <h3 className="text-foreground text-lg font-medium">{block.title}</h3>
                <p className="text-muted-foreground mt-2 text-base leading-relaxed">{block.body}</p>
              </div>
            ))}
          </div>
        </section>
        <SeoFaqSection items={race.faq} />
        <section aria-labelledby="related-heading" className="my-16 max-w-3xl">
          <h2 className={cn(HEADING, 'text-2xl sm:text-3xl')} id="related-heading">
            Pour aller plus loin
          </h2>
          <ul className="mt-6 space-y-3">
            {race.related.map((link) => (
              <li key={link.href}>
                <Link
                  className="text-base font-medium underline underline-offset-4"
                  href={link.href}
                >
                  {link.label}
                </Link>
              </li>
            ))}
          </ul>
        </section>
        <SeoCtaBanner
          subtitle="Crée la course dans tes objectifs : SharpIt construit tes semaines vers elle et les recale quand une séance saute."
          title={`Ta préparation pour ${race.name}`}
        />
      </main>
      <SeoFooter />
    </div>
  );
}
