import * as Sentry from "@sentry/node";
import { scrubSpanAttributes } from "./tracePrivacy.js";

const dsn = process.env.SENTRY_DSN?.trim();

Sentry.init({
  dsn: dsn || undefined,
  enabled: Boolean(dsn),
  tracesSampleRate: 1,
  environment: process.env.SENTRY_ENVIRONMENT?.trim() || process.env.NODE_ENV || "development",
  integrations: (integrations) => integrations.filter((integration) => integration.name !== "Groq"),
  beforeSendSpan(span) {
    scrubSpanAttributes(span.attributes as Record<string, unknown> | undefined);
    return span;
  },
});
