/**
 * OpenModmail
 * Original project by Rathio12
 * Repository: https://github.com/Rathio12/OpenModmail
 *
 * Copyright (c) 2026 Rathio12
 * SPDX-License-Identifier: SEE LICENSE IN LICENSE
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const claim = vi.fn();
const delivered = vi.fn(async () => undefined);
const failed = vi.fn(async () => undefined);
vi.mock("@openmodmail/core", () => ({
  claimPendingDeliveries: (...a: unknown[]) => claim(...a),
  markDelivered: (...a: unknown[]) => delivered(...(a as [])),
  markDeliveryFailed: (...a: unknown[]) => failed(...(a as [])),
}));
vi.mock("./branding", () => ({ getBranding: () => ({}) }));

import { startDeliveryWorker, wakeDelivery } from "./delivery";

const msg = (id: string, over: Record<string, unknown> = {}) => ({
  id,
  content: `hello ${id}`,
  isInternal: false,
  authorName: "Real Name",
  publicName: "Support Team",
  attachments: [],
  ticket: { customer: { discordId: `u-${id}` } },
  ...over,
});

function makeCtx(send: (id: string, payload: unknown) => Promise<void>) {
  return {
    client: {
      users: { fetch: async (id: string) => ({ send: (p: unknown) => send(id, p) }) },
    },
  } as never;
}

describe("delivery worker", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    claim.mockReset();
    delivered.mockClear();
    failed.mockClear();
  });
  afterEach(() => vi.useRealTimers());

  it("delivers a claimed reply under the public (hidden) name and marks it delivered", async () => {
    const sent: unknown[] = [];
    claim.mockResolvedValueOnce([msg("a")]).mockResolvedValue([]);
    const stop = startDeliveryWorker(makeCtx(async (_id, p) => void sent.push(p)));
    await vi.advanceTimersByTimeAsync(10);
    stop();
    expect(sent).toHaveLength(1);
    const text = JSON.stringify(sent[0]);
    expect(text).toContain("Support Team");
    expect(text).not.toContain("Real Name");
    expect(delivered).toHaveBeenCalledWith("a");
  });

  it("records a failure instead of throwing when Discord rejects the DM", async () => {
    claim.mockResolvedValueOnce([msg("b")]).mockResolvedValue([]);
    const stop = startDeliveryWorker(
      makeCtx(async () => {
        throw new Error("Cannot send messages to this user");
      }),
    );
    await vi.advanceTimersByTimeAsync(10);
    stop();
    expect(delivered).not.toHaveBeenCalled();
    expect(failed).toHaveBeenCalledWith("b", "Cannot send messages to this user");
  });

  it("never delivers an internal note", async () => {
    const send = vi.fn(async () => undefined);
    claim.mockResolvedValueOnce([msg("c", { isInternal: true })]).mockResolvedValue([]);
    const stop = startDeliveryWorker(makeCtx(send));
    await vi.advanceTimersByTimeAsync(10);
    stop();
    expect(send).not.toHaveBeenCalled();
    expect(failed).toHaveBeenCalledTimes(1);
  });

  it("polls only every 10s when idle, and wakeDelivery runs it immediately", async () => {
    claim.mockResolvedValue([]);
    const stop = startDeliveryWorker(makeCtx(async () => undefined));
    await vi.advanceTimersByTimeAsync(10);
    expect(claim).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(5000);
    expect(claim).toHaveBeenCalledTimes(1); // no 2s busy-polling
    wakeDelivery();
    await vi.advanceTimersByTimeAsync(100);
    expect(claim).toHaveBeenCalledTimes(2);
    await vi.advanceTimersByTimeAsync(10_000);
    expect(claim).toHaveBeenCalledTimes(3);
    stop();
  });

  it("sends at most 3 DMs at once and keeps draining a full batch", async () => {
    let active = 0;
    let peak = 0;
    const batch = Array.from({ length: 10 }, (_, i) => msg(`m${i}`));
    claim.mockResolvedValueOnce(batch).mockResolvedValue([]);
    const stop = startDeliveryWorker(
      makeCtx(async () => {
        active++;
        peak = Math.max(peak, active);
        await new Promise((r) => setTimeout(r, 20));
        active--;
      }),
    );
    await vi.advanceTimersByTimeAsync(500);
    stop();
    expect(peak).toBe(3);
    expect(delivered).toHaveBeenCalledTimes(10);
    expect(claim.mock.calls.length).toBeGreaterThanOrEqual(2); // a full batch re-polls at once
  });
});
