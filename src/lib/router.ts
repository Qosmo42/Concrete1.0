import { useEffect, useState } from 'react';

export type Route =
  | { page: 'home' }
  | { page: 'chapters' }
  | { page: 'chapter'; id: string }
  | { page: 'compare'; scenarioId?: string }
  | { page: 'lab'; scenarioId?: string }
  | { page: 'quiz'; chapterId?: string }
  | { page: 'glossary' }
  | { page: 'sources' };

export function parseHash(rawHash: string): Route {
  const cleaned = rawHash.replace(/^#\/?/, '').trim();
  if (!cleaned) return { page: 'home' };

  const [pathPart = '', queryPart = ''] = cleaned.split('?');
  const segments = pathPart.split('/').filter(Boolean);
  const params = new URLSearchParams(queryPart);
  const head = segments[0];

  switch (head) {
    case 'chapters':
      return segments[1]
        ? { page: 'chapter', id: decodeURIComponent(segments[1]) }
        : { page: 'chapters' };
    case 'chapter':
      return segments[1]
        ? { page: 'chapter', id: decodeURIComponent(segments[1]) }
        : { page: 'chapters' };
    case 'compare': {
      const scenarioId = segments[1]
        ? decodeURIComponent(segments[1])
        : (params.get('scenario') ?? undefined);
      return scenarioId ? { page: 'compare', scenarioId } : { page: 'compare' };
    }
    case 'lab': {
      const scenarioId = segments[1]
        ? decodeURIComponent(segments[1])
        : (params.get('scenario') ?? undefined);
      return scenarioId ? { page: 'lab', scenarioId } : { page: 'lab' };
    }
    case 'quiz': {
      const chapterId = segments[1]
        ? decodeURIComponent(segments[1])
        : (params.get('chapter') ?? undefined);
      return chapterId ? { page: 'quiz', chapterId } : { page: 'quiz' };
    }
    case 'glossary':
      return { page: 'glossary' };
    case 'sources':
      return { page: 'sources' };
    default:
      return { page: 'home' };
  }
}

export function routeToHash(route: Route): string {
  switch (route.page) {
    case 'home':
      return '#/';
    case 'chapters':
      return '#/chapters';
    case 'chapter':
      return `#/chapters/${encodeURIComponent(route.id)}`;
    case 'compare':
      return route.scenarioId
        ? `#/compare/${encodeURIComponent(route.scenarioId)}`
        : '#/compare';
    case 'lab':
      return route.scenarioId
        ? `#/lab/${encodeURIComponent(route.scenarioId)}`
        : '#/lab';
    case 'quiz':
      return route.chapterId
        ? `#/quiz/${encodeURIComponent(route.chapterId)}`
        : '#/quiz';
    case 'glossary':
      return '#/glossary';
    case 'sources':
      return '#/sources';
  }
}

export function navigate(route: Route): void {
  const nextHash = routeToHash(route);
  if (window.location.hash !== nextHash) {
    window.location.hash = nextHash;
  }
  window.scrollTo({ top: 0, behavior: 'instant' });
}

export function useRoute(): Route {
  const [route, setRoute] = useState<Route>(() =>
    parseHash(window.location.hash),
  );

  useEffect(() => {
    const onHashChange = () => {
      setRoute(parseHash(window.location.hash));
      window.scrollTo({ top: 0, behavior: 'instant' });
    };
    window.addEventListener('hashchange', onHashChange);
    return () => window.removeEventListener('hashchange', onHashChange);
  }, []);

  return route;
}
