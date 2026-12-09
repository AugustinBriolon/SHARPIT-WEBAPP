import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { cn } from '@sharpit/app/lib/utils';
import { CONTAINER, HEADING, LEAD } from '@/components/landing/landing-parts';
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
import { findPlan, PLANS, type TrainingPlan } from '@/content/seo-plans';
import { articleNode, breadcrumbList, faqPage, jsonLdGraph } from '@/seo/json-ld';
import { SITE_ORIGIN } from '@/seo/site';

type Props = { params: Promise<{ plan: string }> };

export function generateStaticParams() {
  return Object.keys(PLANS).map((plan) => ({ plan }));
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const plan = findPlan((await params).plan);
  if (!plan) {
    return {};
  }
  return {
    title: `${plan.metaTitle} · SharpIt`,
    description: plan.metaDescription,
    alternates: { canonical: `${SITE_ORIGIN}/plans/${plan.slug}` },
    robots: { index: true, follow: true },
  };
}

function Weeks({ plan }: { plan: TrainingPlan }) {
  return (
    <section aria-labelledby="weeks-heading" className="my-16 max-w-3xl">
      <h2 className={cn(HEADING, 'text-2xl sm:text-3xl')} id="weeks-heading">
        Le plan, semaine par semaine
      </h2>
      <ol className="mt-8 space-y-6">
        {plan.weeks.map((week, index) => (
          <li
            key={`${index + 1}-${week.focus}`}
            className="border-border/60 scroll-mt-28 rounded-2xl border p-5 sm:p-6"
            id={`semaine-${index + 1}`}
          >
            <h3 className="text-foreground text-lg font-medium">
              Semaine {index + 1} · {week.focus}
            </h3>
            <ul className="text-muted-foreground mt-3 space-y-1.5 text-base">
              {week.sessions.map((session) => (
                <li key={session}>{session}</li>
              ))}
            </ul>
          </li>
        ))}
      </ol>
    </section>
  );
}

export default async function PlanPage({ params }: Props) {
  const plan = findPlan((await params).plan);
  if (!plan) {
    notFound();
  }
  const path = `/plans/${plan.slug}`;
  const trail = [
    { label: 'Accueil', href: '/' },
    { label: 'Plans', href: '/plans' },
    { label: plan.h1 },
  ];
  const jsonLd = jsonLdGraph(
    articleNode({
      path,
      headline: plan.h1,
      description: plan.metaDescription,
      updatedAt: plan.updatedAt,
    }),
    {
      '@type': 'HowTo',
      name: plan.h1,
      totalTime: `P${plan.weeks.length}W`,
      step: plan.weeks.map((week, index) => ({
        '@type': 'HowToStep',
        position: index + 1,
        name: `Semaine ${index + 1} · ${week.focus}`,
        text: week.sessions.join(' ; '),
        url: `${SITE_ORIGIN}${path}#semaine-${index + 1}`,
      })),
    },
    breadcrumbList(trail, path),
    faqPage(plan.faq),
  );

  return (
    <div className="bg-background text-foreground min-h-screen">
      <JsonLdScript data={jsonLd} />
      <SeoHeader />
      <main className={cn(CONTAINER, 'py-8 sm:py-12')}>
        <SeoBreadcrumbs trail={trail} />
        <header className="max-w-3xl">
          <h1 className={cn(HEADING, 'mt-3 text-3xl leading-tight sm:text-5xl')}>{plan.h1}</h1>
          <p className={cn(LEAD, 'mt-4 text-base sm:text-xl')}>{plan.tagline}</p>
          <SeoUpdated date={plan.updatedAt} />
        </header>

        <DirectAnswerBox
          directAnswer={plan.directAnswer}
          sharpitPunchline="Dans SharpIt, ce type de plan se construit vers ta course et se recale quand une séance saute."
        />

        <section aria-labelledby="before-heading" className="my-16 max-w-3xl">
          <h2 className={cn(HEADING, 'text-2xl sm:text-3xl')} id="before-heading">
            Avant de commencer
          </h2>
          <ul className="text-foreground mt-6 list-disc space-y-2 pl-5 text-base">
            {plan.prerequisites.map((line) => (
              <li key={line}>{line}</li>
            ))}
          </ul>
          <h3 className="text-foreground mt-10 text-lg font-medium">Les intensités du plan</h3>
          <dl className="mt-4 space-y-2 text-base">
            {plan.intensities.map((intensity) => (
              <div key={intensity.name} className="flex gap-3">
                <dt className="text-foreground w-16 shrink-0 font-medium">{intensity.name}</dt>
                <dd className="text-muted-foreground">{intensity.how}</dd>
              </div>
            ))}
          </dl>
        </section>

        <Weeks plan={plan} />
        <SeoFaqSection items={plan.faq} />

        <section aria-labelledby="related-heading" className="my-16 max-w-3xl">
          <h2 className={cn(HEADING, 'text-2xl sm:text-3xl')} id="related-heading">
            Pour aller plus loin
          </h2>
          <ul className="mt-6 space-y-3">
            {plan.related.map((link) => (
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
          <p className="text-muted-foreground mt-6 text-sm">
            Ce plan est un cadre général, pas un avis médical. Écoute ta fatigue et adapte-le.
          </p>
        </section>

        <SeoCtaBanner
          subtitle="SharpIt construit ta semaine vers ta course, la relit chaque matin et la recale quand une séance saute."
          title="Un plan qui suit ta vie"
        />
      </main>
      <SeoFooter />
    </div>
  );
}
