import { createFileRoute } from "@tanstack/react-router";
export const Route = createFileRoute("/api/public/ai-worker/v1/heartbeat")({
  server: { handlers: { POST: async ({ request }) => {
    const { handleWorker } = await import("@/lib/worker.server");
    return handleWorker(request, "heartbeat");
  } } },
});
