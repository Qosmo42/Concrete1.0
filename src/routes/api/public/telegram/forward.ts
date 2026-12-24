import { createFileRoute } from "@tanstack/react-router";
export const Route = createFileRoute("/api/public/telegram/forward")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const { acceptsForwarding, receiveForwardedUpdate } = await import("@/lib/telegram.server");
        const key = process.env["TELEGRAM_API_KEY"];
        if (
          !key ||
          !acceptsForwarding(request.headers.get("X-MickeyRadio-Forwarding-Secret") ?? "", key)
        )
          return new Response("Unauthorized", { status: 401 });
        const { boundedText } = await import("@/lib/content-sources.server");
        const { telegramUpdate } = await import("@/lib/telegram.server");
        let update;
        try {
          update = telegramUpdate.parse(JSON.parse(await boundedText(new Response(request.body), 20000)));
        } catch {
          return Response.json({ ok: false }, { status: 400 });
        }
        try {
          await receiveForwardedUpdate(update);
          return Response.json({ ok: true });
        } catch {
          // A failed storage operation is retryable; 400 would discard the sender's outbox item.
          console.error("Telegram forwarding storage failed");
          return Response.json({ ok: false }, { status: 500 });
        }
      },
    },
  },
});
