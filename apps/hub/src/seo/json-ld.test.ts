import { describe, expect, it } from 'vitest';
import { articleNode, breadcrumbList, jsonLdGraph } from './json-ld';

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
});
