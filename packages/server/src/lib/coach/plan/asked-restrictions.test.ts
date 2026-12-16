import { describe, expect, it } from 'vitest';
import { askedRestrictions } from './asked-restrictions';

/** Monday 4 January 2027. */
const monday = new Date('2027-01-04T00:00:00');
const closed = (focus: string) =>
  askedRestrictions(focus, monday, 7)
    .filter((window) => window.trainingConstraint === 'NONE')
    .map((window) => window.startDate);
const without = (focus: string) =>
  askedRestrictions(focus, monday, 7).map(
    (window) =>
      `${window.startDate} ${['RUN', 'BIKE', 'SWIM', 'STRENGTH'].filter((sport) => !window.allowedDisciplines.includes(sport as never))}`,
  );

describe('askedRestrictions', () => {
  it.each([
    ['Week-end libre', ['2027-01-09', '2027-01-10']],
    ['Free weekend', ['2027-01-09', '2027-01-10']],
    ['Deux sorties vélo, repos vendredi', ['2027-01-08']],
    ['Plus léger et rien le mardi', ['2027-01-05']],
  ])('closes the days of « %s »', (focus, days) => {
    expect(closed(focus)).toEqual(days);
  });

  it('leaves a sport out of the week, or of the day named with it', () => {
    expect(without('Sans course à pied')).toHaveLength(7);
    expect(without('Sans course à pied')[0]).toBe('2027-01-04 RUN');
    expect(without('No running')[6]).toBe('2027-01-10 RUN');
    expect(without('pas de vélo le jeudi')).toEqual(['2027-01-07 BIKE']);
    expect(without('Je n’ai pas de piscine')[0]).toBe('2027-01-04 SWIM');
  });

  it.each([
    undefined,
    '',
    'Plus léger',
    'Séances courtes',
    'Je suis libre samedi',
    'Sortie longue dimanche',
    'Sans course longue',
    'Pas de course de plus d’une heure',
    'Beaucoup de vélo',
  ])('reads nothing into « %s »', (focus) => {
    expect(askedRestrictions(focus, monday, 7)).toEqual([]);
  });
});
