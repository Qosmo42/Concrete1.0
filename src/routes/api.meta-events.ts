import { createFileRoute } from "@tanstack/react-router";

const ALLOWED_EVENTS = new Set(["PageView", "ViewContent", "Lead", "InitiateCheckout", "Purchase"]);
type Payload = { eventName?: string; eventId?: string; mode?: "test" | "live"; testEventCode?: string; eventSourceUrl?: string };

function json(data: unknown, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store", "x-content-type-options": "nosniff" },
  });
}

export const Route = createFileRoute("/api/meta-events")({
  server: {
    handlers: {
      GET: async () => json({ configured: Boolean(process.env["META_PIXEL_ID"] && process.env["META_ACCESS_TOKEN"]) }),
      POST: async ({ request }) => {
        const origin = request.headers.get("origin");
        const requestUrl = new URL(request.url);
        if (!origin || new URL(origin).origin !== requestUrl.origin) return json({ error: "Origem não autorizada." }, 403);
        const pixelId = process.env["META_PIXEL_ID"] || "29042030148811943";
        const accessToken = process.env["META_ACCESS_TOKEN"];
        if (!accessToken) return json({ error: "CAPI não configurada: define META_ACCESS_TOKEN nos segredos do servidor." }, 503);
        let body: Payload;
        try { body = await request.json() as Payload; } catch { return json({ error: "JSON inválido." }, 400); }
        if (!body.eventName || !ALLOWED_EVENTS.has(body.eventName) || !body.eventId || body.eventId.length > 100) return json({ error: "Evento ou identificador inválido." }, 400);
        const isTest = body.mode === "test";
        if (body.eventName === "Purchase" && !isTest) return json({ error: "Purchase em produção só pode ser enviado após confirmação real de pagamento." }, 400);
        if (isTest && (!body.testEventCode || !/^[A-Za-z0-9_-]{3,80}$/.test(body.testEventCode))) return json({ error: "Código de teste da Meta inválido ou em falta." }, 400);
        let eventSourceUrl = requestUrl.origin;
        if (typeof body.eventSourceUrl === "string") {
          try { const candidate = new URL(body.eventSourceUrl); if (candidate.origin === requestUrl.origin) eventSourceUrl = candidate.toString(); } catch { /* use origin fallback */ }
        }
        const forwardedFor = request.headers.get("x-forwarded-for");
        const clientIp = forwardedFor?.split(",")[0]?.trim();
        const userAgent = request.headers.get("user-agent") || undefined;
        const event: Record<string, unknown> = {
          event_name: body.eventName,
          event_time: Math.floor(Date.now() / 1000),
          event_id: body.eventId,
          action_source: "website",
          event_source_url: eventSourceUrl,
          user_data: { ...(clientIp ? { client_ip_address: clientIp } : {}), ...(userAgent ? { client_user_agent: userAgent } : {}) },
          custom_data: { currency: "AOA", ...(body.eventName === "Purchase" ? { value: 4500, content_name: "Evento de demonstração", content_type: "product" } : {}) },
        };
        const graphVersion = process.env["META_GRAPH_API_VERSION"] || "v26.0";
        const endpoint = new URL(`https://graph.facebook.com/${graphVersion}/${encodeURIComponent(pixelId)}/events`);
        endpoint.searchParams.set("access_token", accessToken);
        const payload: Record<string, unknown> = { data: [event] };
        if (isTest) payload["test_event_code"] = body.testEventCode;
        try {
          const response = await fetch(endpoint, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(payload) });
          const result = await response.json().catch(() => ({})) as { events_received?: number; messages?: string[]; error?: { message?: string; code?: number; error_subcode?: number } };
          if (!response.ok || result.error) {
            console.error("Meta CAPI error", response.status, result.error?.code, result.error?.error_subcode, result.error?.message);
            return json({ error: result.error?.message || "A Meta rejeitou o evento.", metaCode: result.error?.code }, 502);
          }
          return json({ success: true, eventsReceived: result.events_received ?? 1, messages: result.messages ?? [], mode: isTest ? "test" : "live" });
        } catch (error) {
          console.error("Meta CAPI network error", error);
          return json({ error: "Não foi possível contactar a Meta." }, 502);
        }
      },
    },
  },
});
