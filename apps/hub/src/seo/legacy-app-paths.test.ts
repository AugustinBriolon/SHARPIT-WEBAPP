import { describe, expect, it } from 'vitest';
import { LEGACY_APEX_RENAMES, LEGACY_APP_SEGMENTS, legacyRedirects } from './legacy-app-paths';
import { publicPaths } from './site';

describe('the legacy app redirects', () => {
  it('never shadow a page the apex serves', () => {
    const apexSegments = new Set(publicPaths().map((path) => path.split('/')[1]));
    expect(LEGACY_APP_SEGMENTS.filter((segment) => apexSegments.has(segment))).toEqual([]);
    for (const { destination } of LEGACY_APEX_RENAMES) {
      expect(publicPaths()).toContain(destination);
    }
  });

  it('send each old path, and what is under it, to the web app for good', () => {
    const redirects = legacyRedirects();
    expect(redirects).toContainEqual({
      source: '/today',
      destination: 'https://web.sharpit.app/today',
      permanent: true,
    });
    expect(redirects).toContainEqual({
      source: '/plan/:path*',
      destination: 'https://web.sharpit.app/plan/:path*',
      permanent: true,
    });
    expect(redirects.every((redirect) => redirect.permanent)).toBe(true);
  });
});
