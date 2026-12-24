import { createFileRoute } from "@tanstack/react-router";
export const Route = createFileRoute("/api/public/listener/v1/clips/$id")({
  server: { handlers: {
    PATCH: async ({ request, params }) => (await import("@/lib/listener-library.server")).handleListenerLibrary(request, "clip-edit", params.id),
    DELETE: async ({ request, params }) => (await import("@/lib/listener-library.server")).handleListenerLibrary(request, "clip-delete", params.id),
  } },
});
