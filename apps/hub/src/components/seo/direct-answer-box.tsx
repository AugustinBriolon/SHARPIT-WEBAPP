import { cn } from '@sharpit/app/lib/utils';
import { SEO_UI, type Locale } from '@/seo/locale';

/**
 * The page's answer in one paragraph, first after the title: what answer engines quote. Plain
 * content on one neutral surface; SharpIt's take, when there is one, follows under a rule.
 */
export function DirectAnswerBox({
  directAnswer,
  sharpitPunchline,
  className,
  locale = 'fr',
}: {
  directAnswer: string;
  sharpitPunchline?: string;
  className?: string;
  locale?: Locale;
}) {
  return (
    <section
      aria-label={SEO_UI[locale].summary}
      className={cn(
        'bg-card border-border my-8 max-w-3xl rounded-2xl border p-6 sm:p-8',
        className,
      )}
    >
      <p className="text-foreground text-base leading-relaxed sm:text-lg">{directAnswer}</p>
      {sharpitPunchline ? (
        <p className="border-border text-muted-foreground mt-6 border-t pt-5 text-sm leading-relaxed sm:text-base">
          <span className="text-foreground font-medium">{SEO_UI[locale].punchline}</span>
          {sharpitPunchline}
        </p>
      ) : null}
    </section>
  );
}
