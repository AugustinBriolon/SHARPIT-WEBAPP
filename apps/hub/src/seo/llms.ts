import { LANDING_FAQ, LANDING_PRICING } from '@sharpit/app/lib/landing/landing-copy';
import { ABOUT, ABOUT_PATH } from '@/content/about';
import { COMPETITORS } from '@/content/seo-competitors';
import { GUIDES } from '@/content/seo-guides';
import { PILLARS } from '@/content/seo-pillars';
import { ROUNDUPS } from '@/content/seo-roundups';
import { articleHref, HELP_CATEGORIES } from '@/help/help-center';
import { SITE_ORIGIN } from './site';

const link = (title: string, path: string, note: string) =>
  `- [${title}](${SITE_ORIGIN}${path}): ${note}`;

/** sharpit.app/llms.txt (llmstxt.org): the site said in markdown, built from the copy the pages render. */
export function llmsTxt(): string {
  const [free, pro] = LANDING_PRICING.tiers;
  return [
    '# SharpIt',
    '',
    '> SharpIt est une application iPhone de coach d’endurance par IA pour le triathlon, la course, le vélo et la natation. Elle construit la semaine vers la course de l’athlète, la relit chaque matin avec les mesures de sa montre et recale le plan quand une séance saute. Site et application en français.',
    '',
    `- Prix : ${free.name} ${free.price} (${free.body}) ${pro.name} : ${pro.price}. ${pro.body}`,
    ...LANDING_FAQ.items.map((item) => `- ${item.question} ${item.answer}`),
    '',
    '## Coachs par sport',
    '',
    ...Object.values(PILLARS).map((p) => link(p.h1, `/${p.slug}`, p.metaDescription)),
    '',
    '## À propos',
    '',
    link(ABOUT.h1, ABOUT_PATH, ABOUT.metaDescription),
    '',
    ...HELP_CATEGORIES.flatMap((category) => [
      `## Aide : ${category.title}`,
      '',
      ...category.articles.map((article) =>
        link(article.title, articleHref(category, article), article.summary),
      ),
      '',
    ]),
    '## Comparatifs et guides',
    '',
    ...Object.values(ROUNDUPS).map((r) => link(r.h1, `/comparatifs/${r.slug}`, r.metaDescription)),
    ...Object.values(COMPETITORS).map((c) =>
      link(c.h1, `/alternatives/${c.slug}`, c.metaDescription),
    ),
    ...Object.values(GUIDES).map((g) => link(g.h1, `/guides/${g.slug}`, g.metaDescription)),
    '',
  ].join('\n');
}
