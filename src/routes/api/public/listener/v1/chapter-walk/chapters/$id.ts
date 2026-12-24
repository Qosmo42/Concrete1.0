import { createFileRoute } from "@tanstack/react-router";
export const Route = createFileRoute("/api/public/listener/v1/chapter-walk/chapters/$id")({
  server: { handlers: {
    GET: async ({ request, params }) => (await import("@/lib/listener-home.server")).handleListenerHome(request, "cw-chapter", params.id),
  } },
});
