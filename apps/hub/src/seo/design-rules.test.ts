import { readdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

// The SEO templates and their pages, checked against docs/design/DESIGN_RULES.md. The landing has
// its own motion exception and is not scanned here.
const SCANNED = [
  'components/seo',
  'components/tools',
  'app/(piliers)',
  'app/en',
  'app/plans',
  'app/lexique',
  'app/outils',
  'app/guides',
  'app/alternatives',
  'app/comparatifs',
  'app/a-propos',
];

const BANNED: [RegExp, string][] = [
  [/font-(semibold|bold|extrabold)|<strong/, 'no bold: 400 and 500 only'],
  [/\buppercase\b|tracking-wide/, 'no all caps, no tracked eyebrow labels'],
  [/bg-gradient|from-\w+-\d|blur-\d/, 'no gradients, no glow'],
  [/shadow-(sm|md|lg|xl|2xl)/, 'shadows only on what floats'],
  [/transition-all/, 'name the transitioned properties'],
  [
    /(text|bg|border|ring)-(highlight|emerald|green|lime|red|blue|purple)-?/,
    'semantic tokens, accent only on change',
  ],
  [/#[0-9a-fA-F]{6}\b|oklch\(/, 'no raw colour values in components'],
];

function files(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const full = path.join(dir, name);
    if (statSync(full).isDirectory()) {
      return files(full);
    }
    return full.endsWith('.tsx') ? [full] : [];
  });
}

describe('the SEO pages follow the design rules', () => {
  const root = path.join(process.cwd(), 'src');
  const scanned = SCANNED.flatMap((dir) => files(path.join(root, dir)));

  it('scans every template', () => {
    expect(scanned.length).toBeGreaterThan(20);
  });

  it.each(BANNED)('%s', (pattern, rule) => {
    const offenders = scanned.filter((file) => pattern.test(readFileSync(file, 'utf8')));
    expect(
      offenders.map((file) => path.relative(root, file)),
      rule,
    ).toEqual([]);
  });
});
