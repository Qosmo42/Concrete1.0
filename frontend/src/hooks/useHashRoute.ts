import { useEffect, useState } from "react";

export const ROUTES = ["overview", "margin", "peer", "methodology"] as const;
export type Route = (typeof ROUTES)[number];

export function parseHash(hash: string): Route {
  const r = hash.replace(/^#\/?/, "").split(/[?/]/)[0];
  return (ROUTES as readonly string[]).includes(r) ? (r as Route) : "overview";
}

export function useHashRoute(): Route {
  const [route, setRoute] = useState<Route>(() => parseHash(window.location.hash));
  useEffect(() => {
    const on = () => {
      setRoute(parseHash(window.location.hash));
      window.scrollTo({ top: 0 });
    };
    window.addEventListener("hashchange", on);
    return () => window.removeEventListener("hashchange", on);
  }, []);
  return route;
}
