import * as Sentry from "@sentry/node";

import { ENV } from "../env.server";

export type ServerErrorSource = "orpc_openapi" | "orpc_rpc" | "hono";

let sentryEnabled = false;

export const initServerSentry = (): boolean => {
  const dsn = ENV.SENTRY_DSN?.trim();
  if (!dsn) {
    return false;
  }

  try {
    Sentry.init({
      dsn,
      environment: ENV.NODE_ENV,
      release: ENV.SENTRY_RELEASE?.trim() || undefined,
      tracesSampleRate: ENV.SENTRY_TRACES_SAMPLE_RATE,
      enableOpenTelemetrySetup: true,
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
    });

    sentryEnabled = Sentry.getClient() !== undefined;
    return sentryEnabled;
  } catch (error) {
    console.warn("[observability] Sentry initialization failed", error);
    return false;
  }
};

export const captureServerError = (
  error: unknown,
  context: { source: ServerErrorSource }
): void => {
  if (!(sentryEnabled && Sentry.getClient())) {
    return;
  }

  Sentry.withScope((scope) => {
    scope.setTag("error_source", context.source);
    scope.setContext("error_source", { source: context.source });
    Sentry.captureException(error);
  });
};
