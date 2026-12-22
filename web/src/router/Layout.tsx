import { Suspense } from "react";
import { Outlet, useLocation } from "react-router-dom";
import { Spinner } from "@/components/common/Spinner";
import { usePageTitle } from "@/hooks/usePageTitle";
import { AppShell } from "./AppShell";
import { shellRouteAt } from "./routes";

export function Layout() {
  const { pathname } = useLocation();
  const route = shellRouteAt(pathname);
  usePageTitle(route?.title);

  return (
    <AppShell>
      <Suspense fallback={<Spinner />}>
        <Outlet />
      </Suspense>
    </AppShell>
  );
}
