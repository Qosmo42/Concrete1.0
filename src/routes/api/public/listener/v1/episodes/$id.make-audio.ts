import { createFileRoute } from "@tanstack/react-router";
export const Route = createFileRoute("/api/public/listener/v1/episodes/$id/make-audio")({
  server: { handlers: { POST: async ({ request, params }) => {
    const { handleListener } = await import("@/lib/listener.server");
    return handleListener(request, "make-audio", params.id);
  } } },
});
