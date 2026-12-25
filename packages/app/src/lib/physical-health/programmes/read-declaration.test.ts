import { describe, expect, it } from 'vitest';
import { COMMON_BODY_PARTS } from '@sharpit/app/lib/physical-health/physical';
import { REHAB_PROGRAMMES } from './catalog';
import { proposedProgrammes } from './match';
import { declarationProblem, isBodyPlace, readDeclaration } from './read-declaration';

describe('readDeclaration', () => {
  it.each([
    ['genou droit douloureux', 'Genou', 'RIGHT', 'PAIN'],
    ['Nerf sciatique', 'Lombaires', null, 'PAIN'],
    ['mal au mollet gauche', 'Mollet', 'LEFT', 'PAIN'],
    ['pieds en canard', 'Pied', null, 'POSTURE'],
    ['Épaules enroulées vers l’avant', 'Épaule', null, 'POSTURE'],
    ['Bassin rétroversé', 'Bassin', null, 'POSTURE'],
    ['hanches raides des deux côtés', 'Hanche', 'BILATERAL', 'MOBILITY'],
    ['left knee pain', 'Genou', 'LEFT', 'PAIN'],
    ['douleur au coude', 'Coude', null, 'PAIN'],
  ])('reads « %s »', (text, bodyPart, side, category) => {
    expect(readDeclaration(text)).toMatchObject({ status: 'clear', bodyPart, side, category });
  });

  it.each([
    ['genuo droit douloureu', 'genou droit douloureux'],
    ['Genoux doit douloureux', null],
    ['cheville gauhce', 'cheville gauche'],
    ['epaule droite', null],
    ['nerf siatique', 'nerf sciatique'],
    ['tandinite', 'tendinite'],
    ['mains engourdies', null],
  ])('corrects « %s »', (text, corrected) => {
    expect(readDeclaration(text).corrected).toBe(corrected);
  });

  it('asks where when only a feeling is said', () => {
    expect(readDeclaration('j’ai mal').status).toBe('vague');
  });

  it.each([
    'azertyuiop',
    'pizza',
    'mon chat est beau',
    'qsdfghjkl',
    'test',
    '12345',
    'maintenant',
    'encore',
  ])('does not take « %s » for a pain', (text) => {
    expect(readDeclaration(text).status).toBe('unknown');
  });
});

describe('declarationProblem', () => {
  it('accepts every place the app offers and the titles it writes itself', () => {
    for (const part of COMMON_BODY_PARTS) {
      expect(isBodyPlace(part), part).toBe(true);
      expect(declarationProblem({ title: `Douleur · ${part}`, bodyPart: part }), part).toBeNull();
    }
  });

  it('says which field is not real', () => {
    expect(declarationProblem({ title: 'pizza', bodyPart: 'Genou' })?.field).toBe('title');
    expect(declarationProblem({ title: 'Douleur', bodyPart: 'Table' })?.field).toBe('bodyPart');
    expect(declarationProblem({ title: 'Genou', description: 'qsdfg wxcvbn' })?.field).toBe(
      'description',
    );
  });

  it('keeps a note written in ordinary words, abbreviations included', () => {
    const description = 'Depuis 3 sem, ça tire qd je descends les escaliers, RAS sinon';
    expect(declarationProblem({ title: 'Genou', bodyPart: 'Genou', description })).toBeNull();
  });
});

describe('proposedProgrammes', () => {
  const zone = (title: string, bodyPart: string | null, category: string) =>
    proposedProgrammes({ title, bodyPart, category }).map(({ id }) => id);

  it('puts what the words name first', () => {
    expect(zone('Nerf sciatique', 'Ischio', 'PAIN')[0]).toBe('sciatica');
    expect(zone('Pied en canard', 'Pied', 'POSTURE')[0]).toBe('out-toeing');
    expect(zone('Bassin rétroversé', 'Bassin', 'POSTURE')).toEqual(['pelvic-tilt']);
    expect(zone('Épaules enroulées vers l’avant', 'Épaule', 'POSTURE')[0]).toBe(
      'rounded-shoulders',
    );
  });

  it('asks between the pains of a place when nothing names one', () => {
    expect(zone('Douleur · Genou', 'Genou', 'PAIN')).toEqual([
      'patellofemoral',
      'iliotibial-band',
      'patellar-tendinopathy',
    ]);
  });

  it('proposes nothing where there is no programme', () => {
    expect(zone('Douleur · Coude', 'Coude', 'PAIN')).toEqual([]);
  });
});

describe('the programmes', () => {
  it('each say when to see someone, and exercise nothing a doctor must see first', () => {
    for (const programme of REHAB_PROGRAMMES) {
      expect(programme.urgent.fr.length, programme.id).toBeGreaterThan(0);
      expect(programme.urgent.en).toHaveLength(programme.urgent.fr.length);
      expect(programme.phases.map(({ key }) => key)).toEqual(['calm', 'rebuild', 'return']);
      expect(COMMON_BODY_PARTS).toContain(programme.bodyPart);
    }
    expect(REHAB_PROGRAMMES.filter(({ referral }) => referral).map(({ id }) => id)).toEqual([
      'bone-stress',
    ]);
  });
});
