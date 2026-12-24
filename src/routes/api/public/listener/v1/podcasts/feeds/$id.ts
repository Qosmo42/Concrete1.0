import { createFileRoute } from "@tanstack/react-router";
export const Route = createFileRoute("/api/public/listener/v1/podcasts/feeds/$id")({
  server: { handlers: {
    DELETE: async ({ request, params }) => (await import("@/lib/listener-library.server")).handleListenerLibrary(request, "feed-delete", params.id),
  } },
});
