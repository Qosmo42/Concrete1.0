import { createFileRoute } from "@tanstack/react-router";
export const Route = createFileRoute("/api/public/listener/v1/stations/$id/prepare")({
  server: { handlers: {
    POST: async ({ request, params }) => (await import("@/lib/listener-home.server")).handleListenerHome(request, "station-prepare", params.id),
  } },
});
