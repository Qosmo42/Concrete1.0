import { createFileRoute } from "@tanstack/react-router";
export const Route = createFileRoute("/api/public/listener/v1/podcasts/episodes/$id/curate")({
  server: { handlers: {
    POST: async ({ request, params }) => (await import("@/lib/listener-library.server")).handleListenerLibrary(request, "curate", params.id),
  } },
});
