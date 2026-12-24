import { createFileRoute } from "@tanstack/react-router";
export const Route = createFileRoute("/api/public/listener/v1/chapter-walk/chapters/$id/import")({
  server: { handlers: {
    POST: async ({ request, params }) => (await import("@/lib/listener-home.server")).handleListenerHome(request, "cw-import", params.id),
  } },
});
