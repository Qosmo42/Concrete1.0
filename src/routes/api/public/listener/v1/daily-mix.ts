import { createFileRoute } from "@tanstack/react-router";
export const Route = createFileRoute("/api/public/listener/v1/daily-mix")({
  server: { handlers: {
    POST: async ({ request }) => (await import("@/lib/listener-home.server")).handleListenerHome(request, "daily-mix"),
  } },
});
