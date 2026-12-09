'use client';

import { useEffect, useState } from 'react';

/**
 * A number field kept in the page's query string (`?vma=16`), so a result can be shared by
 * copying the URL. Read after mount: the static page renders without it.
 */
export function useQueryNumber(key: string): [string, (value: string) => void] {
  const [value, setValue] = useState('');
  useEffect(() => {
    setValue(new URLSearchParams(window.location.search).get(key) ?? '');
  }, [key]);
  const update = (next: string) => {
    setValue(next);
    const url = new URL(window.location.href);
    if (next) {
      url.searchParams.set(key, next);
    } else {
      url.searchParams.delete(key);
    }
    window.history.replaceState(null, '', url);
  };
  return [value, update];
}

/** « 16,5 » or « 16.5 » as a number; empty is NaN. */
export const parseNumber = (text: string) => (text.trim() ? Number(text.replace(',', '.')) : NaN);
