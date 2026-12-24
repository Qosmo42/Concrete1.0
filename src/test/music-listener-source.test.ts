// @vitest-environment node
import { afterEach, describe, expect, it, vi } from "vitest";
const mocks = vi.hoisted(() => ({ authenticate: vi.fn(), control: vi.fn() }));
vi.mock("@/lib/listener.server", () => ({ authenticateListener: mocks.authenticate, boundedListenerBody: async (r: Request) => new Uint8Array(await r.arrayBuffer()) }));
vi.mock("@/lib/music.server", async original => ({ ...await original<typeof import("@/lib/music.server")>(), controlMusic: mocks.control }));
import { handleMusicListener } from "@/lib/music-listener.server";
afterEach(() => vi.clearAllMocks());
describe("Listener music source commands", () => {
  it.each(["radio", "play", "next", "previous"])("%s uses the shared owner-scoped source-tracking command", async action => {
    const db = {};
    mocks.authenticate.mockResolvedValue({ db, device: { user_id: "owner" } });
    mocks.control.mockResolvedValue({ ok: true });
    const request = new Request(`http://localhost:8080/api/public/listener/v1/music/${action}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ command: "pause", device_id: "phone" }) });
    const response = await handleMusicListener(request, action);
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ ok: true, data: { ok: true } });
    expect(mocks.control).toHaveBeenCalledWith(db, "owner", expect.objectContaining({ command: action, device_id: "phone" }));
  });
  it("refuses unauthenticated commands without sending Spotify requests", async () => {
    mocks.authenticate.mockRejectedValue({ status: 401 });
    const response = await handleMusicListener(new Request("http://localhost:8080/api/public/listener/v1/music/play", { method: "POST" }), "play");
    expect(response.status).toBe(401); expect(mocks.control).not.toHaveBeenCalled();
  });
});