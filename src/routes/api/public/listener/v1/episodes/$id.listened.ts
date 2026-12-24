import { createFileRoute } from "@tanstack/react-router";
export const Route = createFileRoute("/api/public/listener/v1/episodes/$id/listened")({
  server: { handlers: {
    POST: async ({ request, params }) => (await import("@/lib/listener-library.server")).handleListenerLibrary(request, "listened", params.id),
  } },
});
