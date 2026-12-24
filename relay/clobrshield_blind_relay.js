/**
 * ClobrShield Blind Ciphertext Relay Worker (Cloudflare Workers + Durable Objects)
 * Made by Clobr (clobr.org | clobrlm.com)
 *
 * Zero-Office-IP & Zero-Knowledge Architecture:
 *   1. Your ClobrLM Apple Silicon node connects OUTBOUND over WebSocket to `/v1/relay/worker-connect`
 *      using a shared registration bearer secret (`CLOBR_WORKER_TOKEN`). Neither your office IP nor
 *      your home IP is ever published in DNS or exposed to inbound ports.
 *   2. End users connect to `/chat` or `/v1/confidential/*` on `clobrlm.com`.
 *   3. The relay forwards ONLY `ClobrShield` AEAD ciphertext envelopes (`P-256` / `X25519` ECDH +
 *      `AES-256-GCM`) and holds ZERO private KEM decryption keys—making it mathematically blind
 *      to every prompt and every streamed LLM token.
 */

export class ClobrBlindRelayHub {
  constructor(state, env) {
    this.state = state;
    this.env = env;
    this.workerSocket = null;
    this.cachedPubBundle = null;
    this.pendingRequests = new Map();
  }

  async fetch(request) {
    const url = new URL(request.url);

    if (url.pathname === "/v1/relay/worker-connect") {
      const auth = request.headers.get("Authorization") || "";
      const expected = `Bearer ${this.env.CLOBR_WORKER_TOKEN || ""}`;
      if (!this.env.CLOBR_WORKER_TOKEN || auth !== expected) {
        return new Response("Unauthorized worker", { status: 401 });
      }
      const pair = new WebSocketPair();
      const [client, server] = Object.values(pair);
      server.accept();
      this.workerSocket = server;

      server.addEventListener("message", (ev) => {
        try {
          const msg = JSON.parse(typeof ev.data === "string" ? ev.data : new TextDecoder().decode(ev.data));
          if (msg.type === "pubkey_bundle") {
            this.cachedPubBundle = msg.bundle;
          } else if (msg.type === "cipher_frame" && msg.request_id) {
            const sink = this.pendingRequests.get(msg.request_id);
            if (sink) {
              sink.enqueue(`data: ${JSON.stringify(msg.frame)}\n\n`);
              if (msg.frame && msg.frame.final) {
                sink.close();
                this.pendingRequests.delete(msg.request_id);
              }
            }
          }
        } catch (_err) {}
      });

      server.addEventListener("close", () => {
        if (this.workerSocket === server) this.workerSocket = null;
      });

      return new Response(null, { status: 101, webSocket: client });
    }

    if (url.pathname === "/v1/confidential/pubkey") {
      if (!this.cachedPubBundle) {
        return Response.json({ ok: false, error: "No ClobrLM confidential worker connected" }, { status: 503 });
      }
      return Response.json(this.cachedPubBundle);
    }

    if (url.pathname === "/v1/confidential/chat/stream" && request.method === "POST") {
      if (!this.workerSocket) {
        return Response.json({ ok: false, error: "No ClobrLM confidential worker connected" }, { status: 503 });
      }
      const envelope = await request.json();
      if (!envelope || !envelope.ct || !envelope.ephemeral_pub || !envelope.request_id) {
        return Response.json({ ok: false, error: "Opaque ClobrShield ciphertext envelope required" }, { status: 400 });
      }

      const encoder = new TextEncoder();
      const reqId = String(envelope.request_id);
      const stream = new ReadableStream({
        start: (controller) => {
          this.pendingRequests.set(reqId, {
            enqueue: (txt) => controller.enqueue(encoder.encode(txt)),
            close: () => controller.close(),
          });
          this.workerSocket.send(JSON.stringify({ type: "cipher_request", envelope }));
        },
        cancel: () => {
          this.pendingRequests.delete(reqId);
        },
      });

      return new Response(stream, {
        headers: {
          "Content-Type": "text/event-stream",
          "Cache-Control": "no-store",
          "X-ClobrShield-Blind-Relay": "ciphertext-only",
        },
      });
    }

    return new Response("Not found", { status: 404 });
  }
}

export default {
  async fetch(request, env) {
    const id = env.CLOBR_RELAY_HUB.idFromName("primary");
    const stub = env.CLOBR_RELAY_HUB.get(id);
    return stub.fetch(request);
  },
};
