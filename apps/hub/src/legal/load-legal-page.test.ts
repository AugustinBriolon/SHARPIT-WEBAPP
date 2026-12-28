import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { PRIVACY_PURGE_DELAY_DAYS } from '@sharpit/app/lib/privacy/constants';
import { stripLegalMetaHeader } from './load-legal-page';

describe('stripLegalMetaHeader', () => {
  it('keeps the published ## body and drops status meta', () => {
    const raw = `# Politique — brouillon

> **Statut :** brouillon FR
> **Langue :** français

---

## Politique de confidentialité de Sharpit

**Dernière mise à jour :** 2 septembre 2026

### 1. Qui est responsable ?

Augustin Briolon
`;
    const body = stripLegalMetaHeader(raw);
    expect(body.startsWith('## Politique de confidentialité de Sharpit')).toBe(true);
    expect(body).not.toContain('**Statut :**');
    expect(body).toContain('Augustin Briolon');
  });
});

describe('Privacy Santé FR drafts consumed by /privacy and /terms', () => {
  function loadDraft(name: string): string {
    return stripLegalMetaHeader(
      readFileSync(path.join(process.cwd(), 'content/legal', name), 'utf8'),
    );
  }

  it('privacy draft describes the public app with an open, classic signup', () => {
    for (const file of ['PRIVACY_PAGE_FR_V0.md', 'PRIVACY_PAGE_EN_V0.md']) {
      const body = loadDraft(file);
      expect(body).toContain('augustin.briolon@gmail.com');
      expect(body).toContain('Augustin Briolon');
      expect(body).toMatch(/App Store/);
      expect(body).not.toMatch(/\bb[eê]ta\b|cercle restreint|small circle/i);
    }
    expect(loadDraft('PRIVACY_PAGE_FR_V0.md')).toMatch(/création de compte, ouvert à tous/);
  });

  it('terms draft keeps the classic Clerk signup, open to all, no beta', () => {
    const body = loadDraft('TERMS_PAGE_FR_V0.md');
    expect(body).toContain('augustin.briolon@gmail.com');
    expect(body).toMatch(/parcours\s+\*\*classique\*\*|création de compte/i);
    expect(body).toMatch(/ouverte à tous/);
    expect(body).not.toMatch(/\bb[eê]ta\b|cercle restreint/i);
  });
});

describe('Legal pages announce the deletion delay the server applies', () => {
  it.each([
    [
      'PRIVACY_PAGE_FR_V0.md',
      `supprimés définitivement au bout de ${PRIVACY_PURGE_DELAY_DAYS} jours`,
    ],
    [
      'TERMS_PAGE_FR_V0.md',
      `supprimés définitivement au bout de ${PRIVACY_PURGE_DELAY_DAYS} jours`,
    ],
    ['PRIVACY_PAGE_EN_V0.md', `permanently deleted after ${PRIVACY_PURGE_DELAY_DAYS} days`],
  ])('%s', (file, sentence) => {
    const page = readFileSync(path.join(process.cwd(), 'content/legal', file), 'utf8');
    expect(page).toContain(sentence);
  });
});

describe('Privacy policy matches what the iPhone app collects', () => {
  const body = stripLegalMetaHeader(
    readFileSync(path.join(process.cwd(), 'content/legal', 'PRIVACY_PAGE_FR_V0.md'), 'utf8'),
  );

  it('names every data source the App Store privacy manifest declares', () => {
    for (const source of [
      'Apple Santé',
      // Precise location: the routes of Apple Health workouts.
      'tracés GPS',
      'Calendrier de l’iPhone',
      'Micro',
      'Appareil photo',
      'Journal alimentaire',
      'Open Food Facts',
      'Abonnement',
      'Notifications',
    ]) {
      expect(body).toContain(source);
    }
  });

  it.each([
    [
      'PRIVACY_PAGE_FR_V0.md',
      /Photo d’un repas ou jointe[^|]*lue par un modèle d’IA[^|]*ne la conserve pas/,
    ],
    [
      'PRIVACY_PAGE_EN_V0.md',
      /photo of a meal, or joined[^|]*read by an AI model[^|]*does not keep it/,
    ],
  ])('%s says a meal or coach photo is sent to an AI model and not kept', (file, sentence) => {
    const page = readFileSync(path.join(process.cwd(), 'content/legal', file), 'utf8');
    expect(page).toMatch(sentence);
  });

  it('says Apple Health data never goes to iCloud or advertising', () => {
    expect(body).toMatch(/Apple Santé[\s\S]*ni stockées dans iCloud/);
    expect(body).toMatch(/Pas de publicité/);
  });

  it('no longer lists Renpho, withdrawn before launch', () => {
    expect(body).not.toContain('Renpho');
  });
});

describe("Privacy policy meets Garmin's Connect program requirements", () => {
  const read = (name: string) =>
    stripLegalMetaHeader(readFileSync(path.join(process.cwd(), 'content/legal', name), 'utf8'));

  it.each([
    ['FR', 'PRIVACY_PAGE_FR_V0.md'],
    ['EN', 'PRIVACY_PAGE_EN_V0.md'],
  ])('%s states how Garmin data is used, who processes it and that it is not sold', (_, file) => {
    const body = read(file);
    expect(body).toContain('Garmin');
    for (const processor of ['Vercel', 'Neon', 'Google', 'Anthropic', 'OpenAI', 'Langfuse']) {
      expect(body).toContain(processor);
    }
    expect(body).toMatch(/AES-256-GCM/);
    expect(body).toMatch(/Garmin[\s\S]*(?:ni vendues|not sold)/);
    expect(body).toMatch(/(?:entraîner, évaluer ni améliorer|train, evaluate or improve)/);
  });

  it('English policy names the AI transparency statement and the withdrawal path', () => {
    const body = read('PRIVACY_PAGE_EN_V0.md');
    expect(body).toContain('AI transparency');
    expect(body).toMatch(/withdrawal in one gesture/i);
  });

  it('no longer presents Garmin as unofficial nor lists MyFitnessPal as a connector', () => {
    const fr = read('PRIVACY_PAGE_FR_V0.md');
    expect(fr).not.toMatch(/à ce jour \*\*Garmin Connect\*\*/);
    expect(fr).not.toMatch(/\(\*\*Garmin\*\*, \*\*Withings\*\*, \*\*MyFitnessPal\*\*/);
  });
});
