'use client';

import { useLayoutEffect } from 'react';
import { usePathname } from 'next/navigation';

/** The pages opened so far. It is forgotten with a reload, so a reload plays the entrance again. */
const seen = new Set<string>();
let last = '';

/**
 * A page makes its entrance the first time it is opened, and is just there when somebody goes back to it. The entrance
 * itself is CSS and starts with the first paint. This only tells it, before the next page shows, where one came from:
 * nothing on <html> is a fresh load, "in" is a page not seen yet, "back" is one that was.
 */
export function Entrance() {
  const path = usePathname();
  useLayoutEffect(() => {
    if (last && path !== last) document.documentElement.dataset.come = seen.has(path) ? 'back' : 'in';
    last = path;
    seen.add(path);
  }, [path]);
  return null;
}
