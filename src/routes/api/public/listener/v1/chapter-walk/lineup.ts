import { createFileRoute } from "@tanstack/react-router";
export const Route = createFileRoute("/api/public/listener/v1/chapter-walk/lineup")({
  server: { handlers: {
    GET: async ({ request }) => (await import("@/lib/listener-home.server")).handleListenerHome(request, "cw-lineup"),
  } },
});
