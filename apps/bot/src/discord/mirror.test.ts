/**
 * OpenModmail
 * Original project by Rathio12
 * Repository: https://github.com/Rathio12/OpenModmail
 *
 * Copyright (c) 2026 Rathio12
 * SPDX-License-Identifier: SEE LICENSE IN LICENSE
 */

import { beforeEach, describe, expect, it, vi } from "vitest";

const db = vi.hoisted(() => ({
  prisma: {
    message: { findUnique: vi.fn(), findMany: vi.fn() },
    ticket: { findUnique: vi.fn() },
  },
}));
const channelApi = vi.hoisted(() => ({
  createTicketChannel: vi.fn(),
  fetchTicketChannel: vi.fn(),
  setChannelClosed: vi.fn(),
}));
vi.mock("@openmodmail/database", () => db);
vi.mock("@openmodmail/core", () => ({}));
vi.mock("./ticketChannels", () => channelApi);
vi.mock("./branding", () => ({ getBranding: () => ({}), scheduleBranding: vi.fn() }));
vi.mock("./delivery", () => ({ wakeDelivery: vi.fn() }));
vi.mock("./channelCache", () => ({ rememberChannel: vi.fn(), forgetChannel: vi.fn() }));
vi.mock("./dm", () => {
  const seen = new Set<string>();
  return { mirrored: { add: (id: string) => !seen.has(id) && !!seen.add(id) } };
});

import { handleEvent } from "./mirror";

const ctx = { client: {}, workspaceId: "w1" } as never;
const OLD = new Date(Date.now() - 10 * 60_000);

const message = (
  id: string,
  over: Record<string, unknown> = {},
  ticket: Record<string, unknown> = {},
) => ({
  id,
  ticketId: "t1",
  authorType: "CUSTOMER",
  source: "DISCORD",
  isInternal: false,
  authorName: "member",
  authorUserId: null,
  content: `hello ${id}`,
  attachments: [],
  ticket: {
    id: "t1",
    number: 2,
    customerId: "c1",
    status: "OPEN",
    createdAt: OLD,
    discordChannelId: null,
    ...ticket,
  },
  ...over,
});
const event = (id: string) =>
  ({
    type: "message.created",
    workspaceId: "w1",
    ticketId: "t1",
    data: { messageId: id },
  }) as never;

describe("mirror: channel for open tickets that have none", () => {
  const send = vi.fn(async (...args: unknown[]) => void args);
  beforeEach(() => {
    vi.clearAllMocks();
    channelApi.createTicketChannel.mockResolvedValue({ id: "ch1", send });
    channelApi.fetchTicketChannel.mockResolvedValue({ id: "ch1", send });
    db.prisma.ticket.findUnique.mockResolvedValue({
      discordChannelId: null,
      customer: { username: "member" },
    });
    db.prisma.message.findMany.mockResolvedValue([]);
  });

  it("creates one channel for a burst of messages, posts the thread header, and mirrors each message once", async () => {
    const msgs = ["a", "b", "c"].map((i) => message(i));
    db.prisma.message.findUnique.mockImplementation(async ({ where }: { where: { id: string } }) =>
      msgs.find((m) => m.id === where.id),
    );
    db.prisma.message.findMany.mockResolvedValue([...msgs].reverse()); // newest first, as queried
    await Promise.all(msgs.map((m) => handleEvent(ctx, event(m.id))));
    expect(channelApi.createTicketChannel).toHaveBeenCalledTimes(1);
    const titles = send.mock.calls.map((c) => JSON.stringify(c[0]));
    expect(titles.filter((t) => t.includes("Thread #2"))).toHaveLength(1);
    for (const id of ["a", "b", "c"])
      expect(titles.filter((t) => t.includes(`hello ${id}`))).toHaveLength(1);
  });

  it("does not create a channel for a brand-new ticket (the DM handler owns that)", async () => {
    db.prisma.message.findUnique.mockResolvedValue(message("n1", {}, { createdAt: new Date() }));
    await handleEvent(ctx, event("n1"));
    expect(channelApi.createTicketChannel).not.toHaveBeenCalled();
  });

  it("does not create a channel for a closed ticket or for staff messages", async () => {
    db.prisma.message.findUnique.mockResolvedValueOnce(message("x1", {}, { status: "CLOSED" }));
    await handleEvent(ctx, event("x1"));
    db.prisma.message.findUnique.mockResolvedValueOnce(
      message("x2", { authorType: "STAFF", source: "DASHBOARD" }),
    );
    await handleEvent(ctx, event("x2"));
    expect(channelApi.createTicketChannel).not.toHaveBeenCalled();
  });

  it("reuses an existing channel instead of creating another", async () => {
    db.prisma.message.findUnique.mockResolvedValue(message("e1", {}, { discordChannelId: "ch9" }));
    await handleEvent(ctx, event("e1"));
    expect(channelApi.createTicketChannel).not.toHaveBeenCalled();
    expect(channelApi.fetchTicketChannel).toHaveBeenCalledWith(ctx, "ch9");
  });

  it("keeps working when channel creation fails", async () => {
    channelApi.createTicketChannel.mockRejectedValueOnce(new Error("Missing Permissions"));
    db.prisma.message.findUnique.mockResolvedValue(message("f1"));
    await expect(handleEvent(ctx, event("f1"))).resolves.toBeUndefined();
    expect(send).not.toHaveBeenCalled();
  });
});
