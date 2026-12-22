import { createHash } from "node:crypto";
import { createFileRoute } from "@tanstack/react-router";

type ReceiptAnalysis = {
  status: "consistent" | "review" | "inconsistent";
  amount: string | null;
  entity: string | null;
  reference: string | null;
  transactionDate: string | null;
  transactionId: string | null;
  issues: string[];
  summary: string;
};

function json(data: unknown, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      "content-type": "application/json; charset=utf-8",
      "cache-control": "no-store, max-age=0",
      "x-content-type-options": "nosniff",
    },
  });
}

function digits(value: string | null) {
  return (value ?? "").replace(/\D/g, "");
}

type MetaAttribution = Record<string, unknown>;

function safeAttributionValue(value: unknown) {
  return typeof value === "string" ? value.trim().slice(0, 500) : "";
}

async function sendMetaPurchase(request: Request, receiptBase64: string, attribution: MetaAttribution = {}) {
  const pixelId = process.env["META_PIXEL_ID"];
  const accessToken = process.env["META_ACCESS_TOKEN"];
  if (!pixelId || !accessToken) {
    return { status: "not_configured" as const };
  }

  const apiVersion = process.env["META_GRAPH_API_VERSION"] || "v26.0";
  const eventId = createHash("sha256").update(receiptBase64).digest("hex");
  const requestUrl = new URL(request.url);
  const forwardedFor = request.headers.get("x-forwarded-for");
  const clientIp = forwardedFor?.split(",")[0]?.trim() || request.headers.get("x-real-ip") || undefined;
  const userAgent = request.headers.get("user-agent") || undefined;
  const referer = request.headers.get("referer") || requestUrl.origin;
  const suppliedEventUrl = safeAttributionValue(attribution["event_source_url"]);
  let eventSourceUrl = referer;
  if (suppliedEventUrl) {
    try {
      const candidate = new URL(suppliedEventUrl);
      if (candidate.origin === requestUrl.origin) eventSourceUrl = candidate.toString();
    } catch {
      // Ignore malformed client-provided event URLs.
    }
  }

  const utmFields = [
    "utm_source", "utm_medium", "utm_campaign", "utm_term", "utm_content",
    "utm_id", "utm_campaign_id", "utm_adset", "utm_adset_id", "utm_ad",
    "utm_ad_id", "fbclid", "gclid", "ttclid", "msclkid",
  ] as const;
  const attributionData = Object.fromEntries(
    utmFields
      .map((key) => [key, safeAttributionValue(attribution[key])] as const)
      .filter(([, value]) => value.length > 0),
  );
  const fbp = safeAttributionValue(attribution["fbp"]);
  const fbc = safeAttributionValue(attribution["fbc"]);

  const event: Record<string, unknown> = {
    event_name: "Purchase",
    event_time: Math.floor(Date.now() / 1000),
    event_id: eventId,
    action_source: "website",
    event_source_url: eventSourceUrl,
    user_data: {
      ...(clientIp ? { client_ip_address: clientIp } : {}),
      ...(userAgent ? { client_user_agent: userAgent } : {}),
      ...(fbp ? { fbp } : {}),
      ...(fbc ? { fbc } : {}),
    },
    custom_data: {
      currency: "AOA",
      value: 4500,
      content_name: "Verificação Subway Surf",
      content_type: "product",
      order_id: eventId,
      payment_method: "multicaixa_express",
      payment_entity: "00525",
      payment_reference: "963639653",
      ...attributionData,
    },
  };

  try {
    const response = await fetch(`https://graph.facebook.com/${apiVersion}/${encodeURIComponent(pixelId)}/events?access_token=${encodeURIComponent(accessToken)}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ data: [event] }),
    });
    const result = await response.json().catch(() => ({})) as {
      events_received?: number;
      error?: { message?: string; code?: number };
    };
    if (!response.ok || result.error) {
      console.error("Meta CAPI Purchase error:", response.status, result.error?.code, result.error?.message);
      return { status: "error" as const };
    }
    return { status: "sent" as const, eventsReceived: result.events_received ?? 1 };
  } catch (error) {
    console.error("Meta CAPI request failed:", error);
    return { status: "error" as const };
  }
}

export const Route = createFileRoute("/api/analyze-receipt")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const origin = request.headers.get("origin");
        const requestUrl = new URL(request.url);
        if (!origin || new URL(origin).host !== requestUrl.host) {
          return json({ error: "Origem do pedido não autorizada." }, 403);
        }

        const apiKey = process.env["LOVABLE_API_KEY"];
        if (!apiKey) {
          return json({ error: "O serviço de análise por IA ainda não está configurado." }, 503);
        }

        const contentLength = Number(request.headers.get("content-length") ?? 0);
        if (contentLength > 7 * 1024 * 1024) {
          return json({ error: "O ficheiro excede o limite permitido de 5 MB." }, 413);
        }

        let body: { mimeType?: string; base64?: string; attribution?: MetaAttribution };
        try {
          body = await request.json();
        } catch {
          return json({ error: "Pedido inválido." }, 400);
        }

        const mimeType = body.mimeType;
        const base64 = body.base64;
        if (mimeType !== "image/jpeg" && mimeType !== "image/png") {
          return json({ error: "Envie o comprovativo em JPG ou PNG." }, 400);
        }
        if (typeof base64 !== "string" || base64.length < 100 || base64.length > 7 * 1024 * 1024 || !/^[A-Za-z0-9+/]+={0,2}$/.test(base64)) {
          return json({ error: "Imagem inválida ou demasiado grande." }, 400);
        }

        const prompt = `Analisa esta imagem que o utilizador apresenta como comprovativo de pagamento. É uma verificação documental, NÃO uma confirmação bancária.
Dados esperados: moeda Kz; entidade 00525; referência 963639653; valor 4500 Kz.
Extrai apenas o que estiver legível. Compara entidade, referência e valor com os dados esperados.
Procura sinais visíveis de inconsistência (campos contraditórios, texto ilegível, dados em falta, layout ou valores incompatíveis). Não declares que uma imagem é genuína, que não foi editada ou que o dinheiro foi recebido: isso não pode ser provado apenas pela imagem.
Escolhe status "consistent" somente se entidade, referência e valor estiverem legíveis e corresponderem exatamente. Usa "inconsistent" se algum desses campos estiver legível e divergir. Usa "review" se a imagem estiver cortada, ilegível, incompleta ou não parecer um comprovativo.
Responde SOMENTE com JSON válido neste formato:
{"status":"consistent|review|inconsistent","amount":"texto ou null","entity":"texto ou null","reference":"texto ou null","transactionDate":"texto ou null","transactionId":"texto ou null","issues":["..."],"summary":"explicação curta em português"}.`;

        try {
          const aiResponse = await fetch("https://ai.gateway.lovable.dev/v1/chat/completions", {
            method: "POST",
            headers: {
              Authorization: `Bearer ${apiKey}`,
              "Lovable-API-Key": apiKey,
              "X-Lovable-AIG-SDK": "tanstack-ai",
              "Content-Type": "application/json",
            },
            body: JSON.stringify({
              model: "google/gemini-3.7-flash",
              temperature: 0,
              max_tokens: 700,
              response_format: { type: "json_object" },
              messages: [{
                role: "user",
                content: [
                  { type: "text", text: prompt },
                  { type: "image_url", image_url: { url: `data:${mimeType};base64,${base64}` } },
                ],
              }],
            }),
          });

          if (!aiResponse.ok) {
            if (aiResponse.status === 429) return json({ error: "O serviço está ocupado. Aguarde um momento e tente novamente." }, 429);
            if (aiResponse.status === 402) return json({ error: "O limite de créditos de IA foi atingido. Tente novamente mais tarde." }, 503);
            console.error("Lovable AI Gateway error:", aiResponse.status, await aiResponse.text());
            return json({ error: "Não foi possível analisar o comprovativo neste momento." }, 502);
          }

          const payload = await aiResponse.json() as {
            choices?: Array<{ message?: { content?: string | null } }>;
          };
          const raw = payload.choices?.[0]?.message?.content;
          if (!raw) return json({ error: "A análise não devolveu um resultado válido. Tente novamente." }, 502);

          const parsed = JSON.parse(raw) as Partial<ReceiptAnalysis>;
          const validStatus = parsed.status === "consistent" || parsed.status === "review" || parsed.status === "inconsistent";
          if (!validStatus) return json({ error: "A análise recebida não pôde ser validada." }, 502);

          const result: ReceiptAnalysis = {
            status: parsed.status as ReceiptAnalysis["status"],
            amount: typeof parsed.amount === "string" ? parsed.amount.slice(0, 80) : null,
            entity: typeof parsed.entity === "string" ? parsed.entity.slice(0, 40) : null,
            reference: typeof parsed.reference === "string" ? parsed.reference.slice(0, 60) : null,
            transactionDate: typeof parsed.transactionDate === "string" ? parsed.transactionDate.slice(0, 60) : null,
            transactionId: typeof parsed.transactionId === "string" ? parsed.transactionId.slice(0, 80) : null,
            issues: Array.isArray(parsed.issues) ? parsed.issues.filter((item): item is string => typeof item === "string").slice(0, 6).map((item) => item.slice(0, 180)) : [],
            summary: typeof parsed.summary === "string" ? parsed.summary.slice(0, 400) : "Análise documental concluída.",
          };

          // Só envia Purchase se os três dados essenciais forem lidos e corresponderem exatamente.
          // A análise visual não confirma que os fundos entraram na conta bancária.
          const approvedByDocument = result.status === "consistent"
            && digits(result.entity) === "00525"
            && digits(result.reference) === "963639653"
            && digits(result.amount) === "4500";

          const metaEvent = approvedByDocument
            ? await sendMetaPurchase(request, base64, body.attribution ?? {})
            : { status: "not_sent" as const };

          return json({ analysis: result, metaEvent });
        } catch (error) {
          console.error("Receipt analysis failed:", error);
          return json({ error: "Ocorreu um erro durante a análise. Tente novamente." }, 502);
        }
      },
    },
  },
});
