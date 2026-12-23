import * as Sentry from "@sentry/react";

import { ENV } from "@/env";

export type ErrorBoundaryVariant = "page" | "section";

interface HandledErrorContext {
  boundary: ErrorBoundaryVariant;
}

const SANITIZED_URL_KEYS = ["url", "from", "to"] as const;
const SAME_ORIGIN_PATH_PATTERN = /^\//u;

const stripUrlFragment = (value: string) => {
  const index = value.indexOf("#");
  return index === -1 ? value : value.slice(0, index);
};

const getTracePropagationTargets = (): (string | RegExp)[] => {
  if (!ENV.VITE_SERVER_URL) {
    return [SAME_ORIGIN_PATH_PATTERN];
  }

  try {
    return [SAME_ORIGIN_PATH_PATTERN, new URL(ENV.VITE_SERVER_URL).origin];
  } catch {
    return [SAME_ORIGIN_PATH_PATTERN];
  }
};

export const initSentry = (): boolean => {
  const dsn = ENV.VITE_SENTRY_DSN?.trim();
  if (!dsn) {
    return false;
  }

  try {
    Sentry.init({
      dsn,
      environment: ENV.NODE_ENV,
      release: ENV.VITE_SENTRY_RELEASE?.trim() || undefined,
      tracesSampleRate: ENV.VITE_SENTRY_TRACES_SAMPLE_RATE,
      tracePropagationTargets: getTracePropagationTargets(),
      dataCollection: {
        userInfo: true,
        cookies: false,
        httpHeaders: false,
        httpBodies: [],
        urlQueryParams: false,
        graphQL: { document: false, variables: false },
        genAI: { inputs: false, outputs: false },
        databaseQueryData: false,
        stackFrameVariables: false,
      },
      integrations: (integrations) => [
        ...integrations.filter(
          (integration) => integration.name !== "BrowserSession"
        ),
        Sentry.browserTracingIntegration(),
      ],
      beforeBreadcrumb: (breadcrumb) => {
        if (!breadcrumb.data) {
          return breadcrumb;
        }

        let changed = false;
        const data = { ...breadcrumb.data };

        for (const key of SANITIZED_URL_KEYS) {
          const value = data[key];
          if (typeof value === "string") {
            data[key] = stripUrlFragment(value);
            changed = true;
          }
        }

        return changed ? { ...breadcrumb, data } : breadcrumb;
      },
    });

    return Sentry.getClient() !== undefined;
  } catch (error) {
    console.warn("[observability] Sentry initialization failed", error);
    return false;
  }
};

export const captureHandledError = (
  error: unknown,
  context: HandledErrorContext
): void => {
  if (!Sentry.getClient()) {
    return;
  }

  Sentry.withScope((scope) => {
    scope.setTag("error_boundary", context.boundary);
    scope.setContext("error_boundary", { variant: context.boundary });
    Sentry.captureException(error);
  });
};
