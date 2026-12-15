/**
 * Where `api.sharpit.app` lives, in a module with no server import, so a client component can
 * read it without pulling `next/server` into the page's JavaScript.
 */
export const API_HOST = 'api.sharpit.app';

/** Where a production page reaches `api.` when no `NEXT_PUBLIC_API_ORIGIN` is set. */
export const API_ORIGIN = `https://${API_HOST}`;
