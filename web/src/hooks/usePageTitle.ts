import { useEffect } from "react";

export function usePageTitle(pageTitle?: string, options?: { skip?: boolean }) {
  const skip = options?.skip ?? false;

  useEffect(() => {
    if (skip) return;
    document.title = pageTitle ? `${pageTitle} - 慧云快投` : "慧云快投";
    return () => {
      document.title = "慧云快投";
    };
  }, [pageTitle, skip]);
}
