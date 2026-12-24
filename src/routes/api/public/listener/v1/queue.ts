import { createFileRoute } from "@tanstack/react-router";
export const Route = createFileRoute("/api/public/listener/v1/queue")({
  server: { handlers: {
    GET: async ({ request }) => (await import("@/lib/listener.server")).handleListener(request, "queue"),
    PUT: async ({ request }) => (await import("@/lib/listener.server")).handleListener(request, "queue-save"),
  } },
});
