import { createFileRoute } from "@tanstack/react-router";
export const Route = createFileRoute("/api/public/listener/v1/episodes/$id/feedback")({
  server: { handlers: {
    POST: async ({ request, params }) => (await import("@/lib/listener-home.server")).handleListenerHome(request, "feedback", params.id),
  } },
});
