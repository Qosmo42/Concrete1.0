import { describe, expect, it, vi } from "vitest";
import { refreshFeedsWithProgress, type FeedRefreshProgress } from "@/lib/podcast-refresh-progress";

describe("Visible feed refresh progress", () => {
  const feeds = [{ id: "one", title: "First show" }, { id: "two", title: "Second show" }];
  it("reports the current feed before it completes and retains completed results", async () => {
    let finish!: (value: { added: number }) => void;
    const first = new Promise<{ added: number }>(resolve => { finish = resolve; });
    const refresh = vi.fn().mockReturnValueOnce(first).mockResolvedValueOnce({ added: 0 });
    const updates: FeedRefreshProgress[] = [];
    const work = refreshFeedsWithProgress(feeds, refresh, state => updates.push(state));
    expect(updates).toEqual([{ total: 2, completed: 0, added: 0, current: "First show", results: [] }]);
    expect(refresh).toHaveBeenCalledTimes(1);
    finish({ added: 2 });
    expect(await work).toMatchObject({ completed: 2, added: 2, current: null });
    expect(updates.find(state => state.current === "Second show")).toMatchObject({ completed: 1, results: [{ id: "one", added: 2, failed: false }] });
    expect(updates[0]?.results).toEqual([]);
  });
  it("identifies each failure and continues checking subsequent feeds", async () => {
    const refresh = vi.fn().mockRejectedValueOnce(new Error("Unavailable")).mockResolvedValueOnce({ added: 3 });
    const result = await refreshFeedsWithProgress(feeds, refresh, () => {});
    expect(result).toMatchObject({ completed: 2, added: 3, results: [{ id: "one", failed: true, added: 0 }, { id: "two", failed: false, added: 3 }] });
  });
});
