import { describe, expect, it } from 'vitest';
import { articleNode, breadcrumbList, jsonLdGraph, sportsEventNode } from './json-ld';

describe('the shared JSON-LD', () => {
  it('opens every graph with the same organisation and website', () => {
    const [organization, website] = jsonLdGraph()['@graph'];
    expect(organization).toMatchObject({
      '@type': 'Organization',
      '@id': 'https://sharpit.app/#organization',
    });
    expect(website).toMatchObject({
      '@type': 'WebSite',
      publisher: { '@id': organization['@id'] },
    });
  });

  it('keeps only crumbs that are pages, and ends the trail on the page itself', () => {
    const trail = [{ label: 'Accueil', href: '/' }, { label: 'Guides' }, { label: 'Le guide' }];
    const list = breadcrumbList(trail, '/guides/le-guide');
    expect(list.itemListElement).toEqual([
      { '@type': 'ListItem', position: 1, name: 'Accueil', item: 'https://sharpit.app' },
      {
        '@type': 'ListItem',
        position: 2,
        name: 'Le guide',
        item: 'https://sharpit.app/guides/le-guide',
      },
    ]);
  });

  it('dates an article and names its author', () => {
    const node = articleNode({
      path: '/guides/x',
      headline: 'X',
      description: 'd',
      updatedAt: '2026-11-26',
    });
    expect(node).toMatchObject({
      dateModified: '2026-11-26',
      url: 'https://sharpit.app/guides/x',
      author: {
        '@type': 'Person',
        '@id': 'https://sharpit.app/a-propos/auteur#person',
        url: 'https://sharpit.app/a-propos/auteur',
      },
    });
  });

  it('describes a one-day race with its organiser, status and share image', () => {
    const node = sportsEventNode({
      path: '/courses/x-2027',
      name: 'X 2027',
      description: 'd',
      raceDay: '2027-09-12',
      sport: 'Triathlon',
      city: 'Nice',
      country: 'France',
      officialUrl: 'https://example.com/x',
      organizer: { name: 'Org', url: 'https://example.com' },
    });
    expect(node).toMatchObject({
      '@type': 'SportsEvent',
      description: 'd',
      startDate: '2027-09-12',
      endDate: '2027-09-12',
      eventStatus: 'https://schema.org/EventScheduled',
      image: 'https://sharpit.app/courses/x-2027/opengraph-image',
      organizer: { '@type': 'Organization', name: 'Org', url: 'https://example.com' },
      url: 'https://example.com/x',
    });
  });
});
