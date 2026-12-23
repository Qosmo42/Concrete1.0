import "./instrument";

import { QueryClientProvider } from "@tanstack/react-query";
import { createRouter, RouterProvider } from "@tanstack/react-router";
import ReactDOM from "react-dom/client";

import {
  AppErrorBoundary,
  NotFoundFallback,
  SectionErrorFallback,
} from "./components/error-boundary";
import Loader from "./components/loader";
import { getLocale, getTextDirection } from "./paraglide/runtime.js";
import { routeTree } from "./routeTree.gen";
import { orpc, queryClient } from "./utils/orpc";

const router = createRouter({
  routeTree,
  defaultPreload: "intent",
  scrollRestoration: true,
  defaultPendingComponent: () => <Loader />,
  defaultErrorComponent: SectionErrorFallback,
  defaultNotFoundComponent: NotFoundFallback,
  context: { orpc, queryClient },
  Wrap: function WrapComponent({ children }: { children: React.ReactNode }) {
    return (
      <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
    );
  },
});

declare module "@tanstack/react-router" {
  interface Register {
    router: typeof router;
  }
}

const rootElement = document.querySelector<HTMLDivElement>("#app");

if (!rootElement) {
  throw new Error("Root element not found");
}

document.documentElement.lang = getLocale();
document.documentElement.dir = getTextDirection();

if (!rootElement.innerHTML) {
  const root = ReactDOM.createRoot(rootElement);
  root.render(
    <AppErrorBoundary variant="page">
      <RouterProvider router={router} />
    </AppErrorBoundary>
  );
}
