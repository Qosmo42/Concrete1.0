import { describe, it, expect, vi } from "vitest";
import { MusicBrowserPlayer, type BrowserSpotifyPlayer } from "@/lib/music-browser-player";

function fixture() {
  const players: Array<BrowserSpotifyPlayer & { emit: (name: string, data?: { device_id?: string; message?: string }) => void }> = [];
  const devices = vi.fn<() => Promise<Array<{ id: string; is_restricted: boolean }>>>().mockResolvedValue([{ id: "browser-1", is_restricted: false }]);
  const create = vi.fn(async () => {
    const handlers = new Map<string, (data: { device_id?: string; message?: string }) => void>();
    const id = `browser-${players.length + 1}`;
    const player = {
      addListener: (name: string, fn: (data: { device_id?: string; message?: string }) => void) => { handlers.set(name, fn); },
      connect: vi.fn(async () => { handlers.get("ready")?.({ device_id: id }); return true; }),
      disconnect: vi.fn(), pause: vi.fn(async () => {}), activateElement: vi.fn(async () => {}),
      emit: (name: string, data = {}) => handlers.get(name)?.(data),
    };
    players.push(player); return player;
  });
  const status = vi.fn();
  const wait = vi.fn(async () => {});
  return { controller: new MusicBrowserPlayer(create, devices, status, wait), create, devices, players, status, wait };
}
describe("browser Spotify destination readiness", () => {
  it("rebuilds the player on Play after the tab was away, even if the SDK claims it is playing", async () => {
    const f = fixture(); await f.controller.start();
    f.players[0]!.getCurrentState = async () => ({ paused: false });
    f.controller.markHidden(1); expect(f.controller.markVisible(20001)).toBe(true);
    f.devices.mockResolvedValue([{ id: "browser-2", is_restricted: false }]);
    expect(await f.controller.start()).toBe("browser-2"); expect(f.players[0]!.disconnect).toHaveBeenCalledOnce();
  });
  it("rebuilds even after a brief tab switch", async () => {
    const f = fixture(); await f.controller.start();
    f.controller.markHidden(1); expect(f.controller.markVisible(3001)).toBe(true);
  });
  it("keeps the player when the tab was never hidden", async () => {
    const f = fixture(); await f.controller.start();
    expect(f.controller.markVisible(3001)).toBe(false);
    expect(await f.controller.start()).toBe("browser-1"); expect(f.create).toHaveBeenCalledOnce();
  });
  it("restart replaces the player with a fresh device", async () => {
    const f = fixture(); await f.controller.start();
    f.devices.mockResolvedValue([{ id: "browser-2", is_restricted: false }]);
    expect(await f.controller.restart()).toBe("browser-2"); expect(f.controller.lastDevice).toBe("browser-2");
  });
  it("waits until Spotify lists the browser before returning a destination", async () => {
    const f = fixture(); f.devices.mockResolvedValueOnce([]);
    expect(await f.controller.start()).toBe("browser-1");
    expect(f.devices).toHaveBeenCalledTimes(2); expect(f.wait).toHaveBeenCalledOnce();
  });
  it("clears a disconnected ID and reconnects on the next Play", async () => {
    const f = fixture(); await f.controller.start(); f.players[0]!.emit("not_ready");
    expect(f.status).toHaveBeenLastCalledWith("Reconnecting browser player…", "");
    f.devices.mockResolvedValue([{ id: "browser-2", is_restricted: false }]);
    expect(await f.controller.start()).toBe("browser-2"); expect(f.create).toHaveBeenCalledTimes(2);
  });
  it("keeps the browser player alive when Spotify briefly reports not_ready", async () => {
    const f = fixture(); await f.controller.start(); f.players[0]!.emit("not_ready");
    expect(f.players[0]!.disconnect).not.toHaveBeenCalled();
    f.players[0]!.emit("ready", { device_id: "browser-1" });
    expect(f.status).toHaveBeenLastCalledWith("Browser player ready", "browser-1");
  });
  it("reports a recovered device so playback can move back onto it", async () => {
    const f = fixture(); const recovered = vi.fn(); f.controller.onRecovered = recovered;
    await f.controller.start(); expect(recovered).not.toHaveBeenCalled();
    f.players[0]!.emit("not_ready"); f.players[0]!.emit("ready", { device_id: "browser-9" });
    expect(recovered).toHaveBeenCalledWith("browser-9");
  });
  it("replaces stale IDs even when the SDK never sent not_ready", async () => {
    const f = fixture(); await f.controller.start();
    f.devices.mockResolvedValue([{ id: "browser-2", is_restricted: false }]);
    expect(await f.controller.start()).toBe("browser-2"); expect(f.players[0]!.disconnect).toHaveBeenCalledOnce();
  });
  it("shares one readiness promise for concurrent Play clicks", async () => {
    const f = fixture(); const a = f.controller.start(); const b = f.controller.start();
    expect(a).toBe(b); await Promise.all([a,b]); expect(f.create).toHaveBeenCalledOnce();
  });
  it("never returns an unregistered or restricted browser device", async () => {
    const f = fixture(); f.devices.mockResolvedValue([{ id: "browser-1", is_restricted: true }]);
    await expect(f.controller.start()).rejects.toThrow("has not registered");
    expect(f.devices).toHaveBeenCalledTimes(6); expect(f.players[0]!.disconnect).toHaveBeenCalledOnce();
  });
  it("reuses a still-registered browser without restarting its player", async () => {
    const f = fixture(); await f.controller.start(); expect(await f.controller.start()).toBe("browser-1");
    expect(f.create).toHaveBeenCalledOnce();
  });
});