import { LANDING_FAQ, LANDING_PRICING } from '@sharpit/app/lib/landing/landing-copy';
import { ABOUT, ABOUT_PATH } from '@/content/about';
import { AUTHOR, AUTHOR_PATH } from '@/content/author';
import { EN_PAGES } from '@/content/en/pages';
import { PUBLISHED_ARTICLES } from '@/content/published-articles';
import { COMPETITORS } from '@/content/seo-competitors';
import { GUIDES } from '@/content/seo-guides';
import { PILLARS } from '@/content/seo-pillars';
import { ROUNDUPS } from '@/content/seo-roundups';
import { TOOLS } from '@/content/seo-tools';
import { GLOSSARY } from '@/content/seo-glossary';
import { PLANS } from '@/content/seo-plans';
import { RACES } from '@/content/seo-races';
import { allArticles, articleHref, HELP_CATEGORIES } from '@/help/help-center';
import { SITE_ORIGIN } from './site';

const link = (title: string, path: string, note: string) =>
  `- [${title}](${SITE_ORIGIN}${path}): ${note}`;

/** sharpit.app/llms.txt (llmstxt.org): the site said in markdown, built from the copy the pages render. */
export function llmsTxt(): string {
  const [free, pro] = LANDING_PRICING.tiers;
  return [
    '# SharpIt',
    '',
    '> SharpIt est une application iPhone et iPad de coach d’endurance par IA pour le triathlon, la course, le vélo et la natation. Elle construit la semaine vers la course de l’athlète, la relit chaque matin avec les mesures de sa montre et recale le plan quand une séance saute. Application en français et en anglais, site en français avec ses pages principales en anglais.',
    '',
    `- Prix : ${free.name} ${free.price} (${free.body}) ${pro.name} : ${pro.price}. ${pro.body}`,
    ...LANDING_FAQ.items.map((item) => `- ${item.question} ${item.answer}`),
    '',
    '## Coachs par sport et décision du matin',
    '',
    ...Object.values(PILLARS).map((p) => link(p.h1, `/${p.slug}`, p.metaDescription)),
    '',
    '## Version complète',
    '',
    link(
      'Tout le site en un fichier',
      '/llms-full.txt',
      'Faits, coachs par sport, guides, comparatifs et aide, en texte brut.',
    ),
    '',
    '## In English',
    '',
    ...EN_PAGES.map((page) =>
      link(page.title, page.path, `English version of ${SITE_ORIGIN}${page.frPath}`),
    ),
    '',
    '## À propos',
    '',
    link(ABOUT.h1, ABOUT_PATH, ABOUT.metaDescription),
    link(AUTHOR.metaTitle, AUTHOR_PATH, AUTHOR.metaDescription),
    '',
    ...HELP_CATEGORIES.flatMap((category) => [
      `## Aide : ${category.title}`,
      '',
      ...category.articles.map((article) =>
        link(article.title, articleHref(category, article), article.summary),
      ),
      '',
    ]),
    '## Plans d’entraînement',
    '',
    ...Object.values(PLANS).map((p) => link(p.h1, `/plans/${p.slug}`, p.metaDescription)),
    '',
    '## Courses',
    '',
    ...Object.values(RACES).map((r) => link(r.h1, `/courses/${r.slug}`, r.metaDescription)),
    '',
    '## Outils',
    '',
    ...Object.values(TOOLS).map((t) => link(t.h1, `/outils/${t.slug}`, t.metaDescription)),
    '',
    '## Lexique',
    '',
    ...Object.values(GLOSSARY).map((t) => link(t.term, `/lexique/${t.slug}`, t.definition)),
    '',
    '## Comparatifs et guides',
    '',
    ...Object.values(ROUNDUPS).map((r) => link(r.h1, `/comparatifs/${r.slug}`, r.metaDescription)),
    ...Object.values(COMPETITORS).map((c) =>
      link(c.h1, `/alternatives/${c.slug}`, c.metaDescription),
    ),
    ...Object.values(GUIDES).map((g) => link(g.h1, `/guides/${g.slug}`, g.metaDescription)),
    ...PUBLISHED_ARTICLES.map((a) => link(a.title, `/guides/${a.slug}`, a.metaDescription)),
    '',
  ].join('\n');
}

const section = (title: string, path: string, ...parts: string[]) =>
  [`## ${title}`, '', `Source : ${SITE_ORIGIN}${path}`, '', ...parts.filter(Boolean), ''].join(
    '\n',
  );

const faqText = (faq: readonly { question: string; answer: string }[]) =>
  faq.map((item) => `**${item.question}** ${item.answer}`).join('\n\n');

/** sharpit.app/llms-full.txt: every public page's copy in one markdown file, for engines that read it whole. */
export function llmsFullTxt(): string {
  return [
    llmsTxt().split('\n## ')[0].trim(),
    '',
    section(
      ABOUT.h1,
      ABOUT_PATH,
      ABOUT.lead,
      ABOUT.facts.map((fact) => `- ${fact.label} : ${fact.value}`).join('\n'),
      ...ABOUT.sections.map((s) => `### ${s.title}\n\n${s.body}`),
    ),
    ...Object.values(PILLARS).map((p) =>
      section(
        p.h1,
        `/${p.slug}`,
        p.directAnswer,
        ...p.blocks.map((b) => `### ${b.title}\n\n${b.body}`),
        faqText(p.faq),
      ),
    ),
    ...Object.values(PLANS).map((p) =>
      section(
        p.h1,
        `/plans/${p.slug}`,
        p.directAnswer,
        p.weeks
          .map((w, i) => `- Semaine ${i + 1} (${w.focus}) : ${w.sessions.join(' ; ')}`)
          .join('\n'),
        faqText(p.faq),
      ),
    ),
    ...Object.values(RACES).map((r) =>
      section(
        r.h1,
        `/courses/${r.slug}`,
        r.directAnswer,
        ...r.blocks.map((b) => `### ${b.title}\n\n${b.body}`),
        faqText(r.faq),
      ),
    ),
    ...Object.values(TOOLS).map((t) =>
      section(
        t.h1,
        `/outils/${t.slug}`,
        t.directAnswer,
        ...t.blocks.map((b) => `### ${b.title}\n\n${b.body}`),
        faqText(t.faq),
      ),
    ),
    ...Object.values(GLOSSARY).map((t) =>
      section(t.term, `/lexique/${t.slug}`, t.definition, ...t.body),
    ),
    ...Object.values(GUIDES).map((g) =>
      section(
        g.h1,
        `/guides/${g.slug}`,
        g.directAnswer,
        ...g.steps.map((step) => `### ${step.title}\n\n${step.body}`),
        faqText(g.faq),
      ),
    ),
    ...PUBLISHED_ARTICLES.map((a) =>
      section(a.title, `/guides/${a.slug}`, a.directAnswer, a.body.trim(), faqText(a.faq)),
    ),
    ...Object.values(COMPETITORS).map((c) =>
      section(
        c.h1,
        `/alternatives/${c.slug}`,
        c.directAnswer,
        c.comparisonRows
          .map((r) => `- ${r.feature} : SharpIt, ${r.sharpit} ; ${c.name}, ${r.competitor}`)
          .join('\n'),
        faqText(c.faq),
      ),
    ),
    ...Object.values(ROUNDUPS).map((r) =>
      section(
        r.h1,
        `/comparatifs/${r.slug}`,
        r.directAnswer,
        r.apps.map((app) => `${app.rank}. ${app.name} : ${app.verdict}`).join('\n'),
        faqText(r.faq),
      ),
    ),
    ...allArticles().map(({ category, article }) =>
      section(article.title, articleHref(category, article), article.summary, article.body.trim()),
    ),
  ].join('\n');
}
