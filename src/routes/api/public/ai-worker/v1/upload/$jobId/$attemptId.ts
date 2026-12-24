import { createFileRoute } from "@tanstack/react-router";
export const Route = createFileRoute("/api/public/ai-worker/v1/upload/$jobId/$attemptId")({
  server: { handlers: { PUT: async ({ request, params }) => {
    const { handleWorkerUpload } = await import("@/lib/worker.server");
    return handleWorkerUpload(request, params.jobId, params.attemptId);
  } } },
});
