import { ArrowUpRight, Sparkles } from 'lucide-react';
import { buttonVariants } from '@sharpit/ui/components/ui/button';
import { LANDING_LINKS } from '@sharpit/app/lib/landing/landing-copy';
import { cn } from '@sharpit/app/lib/utils';
import { SEO_UI, type Locale } from '@/seo/locale';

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
  const t = SEO_UI[locale];
  return (
    <section
      aria-label="En résumé"
      className={cn(
        'border-border/80 bg-muted/20 relative my-8 overflow-hidden rounded-2xl border p-6 sm:p-8',
        className,
      )}
    >
      <div className="text-muted-foreground flex items-center gap-2 text-xs font-medium">
        <Sparkles className="text-highlight size-4" aria-hidden />
        <span>{t.summary}</span>
      </div>

      <p className="text-foreground mt-4 text-base leading-relaxed font-normal sm:text-lg">
        {directAnswer}
      </p>

      {sharpitPunchline ? (
        <div className="border-border/60 bg-background/60 mt-6 rounded-xl border p-4">
          <p className="text-foreground text-sm font-medium">
            <span className="text-highlight font-medium">{t.punchline}</span>
            {sharpitPunchline}
          </p>
        </div>
      ) : null}

      <div className="mt-6 flex flex-wrap items-center gap-3">
        <a
          href={LANDING_LINKS.demo}
          className={buttonVariants({
            size: 'default',
            className: 'px-5 font-medium shadow-sm',
          })}
        >
          <span>{t.demo}</span>
          <ArrowUpRight className="ml-1.5 size-4" aria-hidden />
        </a>
        <a
          href={LANDING_LINKS.download}
          rel="noreferrer"
          target="_blank"
          className={buttonVariants({
            size: 'default',
            variant: 'outline',
            className: 'px-5',
          })}
        >
          <span>{t.download}</span>
          <ArrowUpRight className="ml-1.5 size-4" aria-hidden />
        </a>
      </div>
    </section>
  );
}
