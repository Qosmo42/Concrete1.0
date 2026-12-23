import { afterEach, describe, expect, it, vi } from "vitest";
import { copySharedLink } from "@/mansa/utils/copySharedLink";

afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks(); });

describe("copie des liens partagés", () => {
  it("confirme seulement une copie réussie", async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    vi.stubGlobal("navigator", { clipboard: { writeText } });
    expect(await copySharedLink("https://example.com/profile/creator")).toBe(true);
    expect(writeText).toHaveBeenCalledWith("https://example.com/profile/creator");
  });
  it("propose le lien manuellement si la copie est refusée", async () => {
    vi.stubGlobal("navigator", { clipboard: { writeText: vi.fn().mockRejectedValue(new Error("Denied")) } });
    const prompt = vi.spyOn(window, "prompt").mockReturnValue(null);
    expect(await copySharedLink("https://example.com/profile/creator")).toBe(false);
    expect(prompt).toHaveBeenCalledWith("Copiez votre lien :", "https://example.com/profile/creator");
  });
});