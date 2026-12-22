import { useSyncExternalStore } from "react";

export type Route = { name: "all" } | { name: "project"; key: string; focusId: string | null };

const PROJECT_PATH = /^\/p\/([^/]+)\/?$/;

function parse(location: Location): Route {
  const match = PROJECT_PATH.exec(location.pathname);
  if (match?.[1]) {
    const focus = location.hash.replace(/^#/, "");
    return { name: "project", key: decodeURIComponent(match[1]), focusId: focus || null };
  }
  return { name: "all" };
}

const listeners = new Set<() => void>();
let current: Route | null = null;
let currentHref = "";

function snapshot(): Route {
  if (current === null || currentHref !== window.location.href) {
    currentHref = window.location.href;
    current = parse(window.location);
  }
  return current;
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  window.addEventListener("popstate", listener);
  return () => {
    listeners.delete(listener);
    window.removeEventListener("popstate", listener);
  };
}

export function navigate(path: string): void {
  if (path === window.location.pathname + window.location.hash) return;
  window.history.pushState(null, "", path);
  for (const listener of listeners) listener();
}

export const projectPath = (key: string, focusId?: string) =>
  `/p/${encodeURIComponent(key)}${focusId ? `#${focusId}` : ""}`;

export function useRoute(): Route {
  return useSyncExternalStore(subscribe, snapshot, () => ({ name: "all" }) as const);
}
