import { describe, expect, it, vi } from "vitest";
const state = vi.hoisted(() => ({ fail: false }));
vi.mock("@tanstack/react-router", () => ({ createFileRoute: () => (options: unknown) => options }));
vi.mock("@/lib/telegram.server", async () => {
  const { z } = await import("zod");
  return { acceptsForwarding: (header: string) => header === "fixture-signature", telegramUpdate: z.object({ update_id: z.number() }), receiveForwardedUpdate: async () => { if (state.fail) throw new Error("storage unavailable"); } };
});
vi.mock("@/lib/content-sources.server", () => ({ boundedText: async (r: Response) => r.text() }));
import { Route } from "@/routes/api/public/telegram/forward";
const handler = (Route as unknown as { server: { handlers: { POST: (ctx: { request: Request }) => Promise<Response> } } }).server.handlers.POST;
describe("Forwarding retry responses", () => {
  it("rejects invalid input without requesting retries", async () => {
    vi.stubEnv("TELEGRAM_API_KEY", "fixture-key");
    const response = await handler({ request: new Request("https://example.com", { method: "POST", headers: { "X-MickeyRadio-Forwarding-Secret": "fixture-signature" }, body: "invalid" }) });
    expect(response.status).toBe(400);
    vi.unstubAllEnvs();
  });
  it("returns a retryable failure when valid updates cannot be stored", async () => {
    vi.stubEnv("TELEGRAM_API_KEY", "fixture-key");
    state.fail = true;
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    const response = await handler({ request: new Request("https://example.com", { method: "POST", headers: { "X-MickeyRadio-Forwarding-Secret": "fixture-signature" }, body: '{"update_id":123}' }) });
    expect(response.status).toBe(500);
    state.fail = false; log.mockRestore(); vi.unstubAllEnvs();
  });
});