import { readdirSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { TEASER_FORBIDDEN_COPY } from '@sharpit/app/lib/teaser/screens';
import { PROVIDER_CATALOG } from '@sharpit/app/lib/integrations/provider-catalog';
import {
  LANDING_GATE_RULE_COUNT,
  LANDING_HERO,
  LANDING_LINKS,
  LANDING_PRICING,
  LANDING_PRO_YEARLY_PER_MONTH,
  LANDING_SOCIAL_LINKS,
  LANDING_SOURCES,
  landingCopyStrings,
} from '@sharpit/app/lib/landing/landing-copy';

const GATE_RULES_DIR = path.resolve(__dirname, '../../../../server/src/lib/plan-gate/rules');

/** Linked from the iPhone app only, which the web catalog marks as coming soon (ADR-054). */
const LINKED_IN_APP = new Set(['Apple Santé']);

describe('landing copy', () => {
  it('makes no health processing claim (same wall as the teaser)', () => {
    const text = landingCopyStrings().join('\n').toLowerCase();
    for (const forbidden of TEASER_FORBIDDEN_COPY) {
      expect(text, forbidden).not.toContain(forbidden.toLowerCase());
    }
  });

  it('writes every line in sentence case, never in capitals', () => {
    for (const line of landingCopyStrings()) {
      expect(line, line).not.toMatch(/\p{Lu}{4,}/u);
    }
  });

  it('uses no em dash', () => {
    for (const line of landingCopyStrings()) {
      expect(line, line).not.toContain('—');
    }
  });

  it('never names the model behind the coach', () => {
    const text = landingCopyStrings().join('\n');
    expect(text).not.toMatch(/\bIA\b|\bAI\b|intelligence artificielle/i);
  });

  it('names triathlon in the headline, as every competitor does', () => {
    expect(LANDING_HERO.titleLines.join(' ')).toContain('triathlon');
  });

  it('tells the visitor under the button that the free tier needs no card', () => {
    expect(LANDING_HERO.downloadNote).toContain('sans carte bancaire');
  });

  it('lists the free coach week, which free-week.ts opens every thirty days', () => {
    expect(LANDING_PRICING.tiers[0].body).toContain('tous les 30 jours');
  });

  it('shows the yearly Pro price per month, rounded to the cent', () => {
    expect(LANDING_PRO_YEARLY_PER_MONTH).toBe('8,33\u00a0€');
    expect(LANDING_PRICING.tiers[1].price).toBe(
      '12,99\u00a0€ par mois, ou 99,99\u00a0€ par an\u00a0(8,33\u00a0€\u00a0par\u00a0mois)',
    );
  });

  it('sends account actions to the web app and keeps legal pages on the apex', () => {
    expect(LANDING_LINKS.signIn).toBe('https://web.sharpit.app/sign-in');
    expect(LANDING_LINKS.demo).toBe('https://web.sharpit.app/demo');
    expect(LANDING_LINKS.privacy).toBe('/privacy');
  });

  it('points the footer social links at the public Instagram and X accounts', () => {
    expect(LANDING_SOCIAL_LINKS.map((link) => link.href)).toEqual([
      'https://www.instagram.com/sharpit.app/',
      'https://x.com/sharpitapp',
    ]);
  });

  it('counts one guardrail per rule of the plan Gate', () => {
    const rules = readdirSync(GATE_RULES_DIR).filter(
      (file) => file.endsWith('.ts') && !file.endsWith('.test.ts'),
    );
    expect(LANDING_GATE_RULE_COUNT).toBe(rules.length);
  });

  it('claims as connected only the sources the catalog ships', () => {
    const available = new Set(
      PROVIDER_CATALOG.filter((provider) => provider.status === 'available').map((p) => p.name),
    );
    for (const name of LANDING_SOURCES.connected.filter((n) => !LINKED_IN_APP.has(n))) {
      expect(available, name).toContain(name);
    }
    for (const name of LANDING_SOURCES.upcoming) {
      expect(available, name).not.toContain(name);
    }
  });
});

describe('landing download button', () => {
  it('sends the button to the App Store page', () => {
    expect(LANDING_HERO.download.href).toMatch(/^https:\/\/apps\.apple\.com\/app\/sharpit\/id\d+$/);
  });

  it('no longer talks about a beta, since v1 ships on the App Store', () => {
    const text = landingCopyStrings().join('\n');
    expect(text).not.toMatch(/bêta|testflight/i);
  });
});
