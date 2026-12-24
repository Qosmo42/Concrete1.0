/**
 * OpenModmail
 * Original project by Rathio12
 * Repository: https://github.com/Rathio12/OpenModmail
 *
 * Copyright (c) 2026 Rathio12
 * SPDX-License-Identifier: SEE LICENSE IN LICENSE
 */

// Adapter tests: the Discord-facing code (slash commands, staff-channel replies, ticket channels,
// bot status) is driven with fake discord.js objects, so the logic is verified without a live server.
import { beforeEach, describe, expect, it, vi } from "vitest";

const core = vi.hoisted(() => {
  class AppError extends Error {
    constructor(
      public code: string,
      message: string,
    ) {
      super(message);
      this.name = "AppError";
    }
  }
  return {
    AppError,
    findTicketByChannel: vi.fn(),
    postStaffMessage: vi.fn(async () => undefined),
    postSystemMessage: vi.fn(async () => undefined),
    claimTicket: vi.fn(async () => undefined),
    unclaimTicket: vi.fn(async () => undefined),
    closeTicket: vi.fn(async () => undefined),
    reopenTicket: vi.fn(async () => undefined),
    updateTicket: vi.fn(async () => undefined),
    assignTicket: vi.fn(async () => undefined),
    setTicketChannel: vi.fn(async () => undefined),
  };
});
const db = vi.hoisted(() => ({
  prisma: {
    guildLink: { findUnique: vi.fn(), findMany: vi.fn() },
    role: { findMany: vi.fn(async () => []) },
    user: { findUnique: vi.fn() },
    workspace: { findUnique: vi.fn() },
    ticket: { count: vi.fn(async () => 4) },
  },
}));
vi.mock("@openmodmail/core", () => core);
vi.mock("@openmodmail/database", () => db);

import { ActivityType, ChannelType, PermissionFlagsBits } from "discord.js";
import { COMMAND_DEFINITIONS, handleCommand } from "./commands";
import { handleStaffMessage } from "./staffChannel";
import { createTicketChannel, setChannelClosed } from "./ticketChannels";
import { applyStatus } from "./branding";

const ctx = (client: unknown = {}) => ({ client, workspaceId: "w1" }) as never;
const TICKET = { id: "t1", number: 7 };

function interaction(name: string, opts: Record<string, unknown> = {}, over = {}) {
  const calls = { reply: [] as unknown[], editReply: [] as unknown[] };
  return {
    calls,
    i: {
      commandName: name,
      channelId: "c1",
      id: "int1",
      user: { id: "d1" },
      deferred: false,
      replied: false,
      guild: {
        members: {
          fetch: async () => ({
            id: "d1",
            displayName: "Mod",
            guild: { id: "g1" },
            roles: { cache: new Map() },
          }),
        },
      },
      options: {
        getString: (k: string) => opts[k],
        getUser: (k: string) => opts[k],
      },
      reply: async (p: unknown) => void calls.reply.push(p),
      deferReply: async function (this: { deferred: boolean }) {
        this.deferred = true;
      },
      editReply: async (p: unknown) => void calls.editReply.push(p),
      ...over,
    } as never,
  };
}

beforeEach(() => {
  vi.clearAllMocks();
  core.findTicketByChannel.mockResolvedValue(TICKET);
  db.prisma.guildLink.findUnique.mockResolvedValue({ roleMappings: {} });
  db.prisma.user.findUnique.mockResolvedValue({ id: "u1", alias: "Support Team" });
});

describe("slash commands", () => {
  it("registers every documented command", () => {
    expect(COMMAND_DEFINITIONS.map((c) => c.name).sort()).toEqual(
      ["assign", "claim", "close", "note", "priority", "reopen", "unclaim"].sort(),
    );
  });

  it("refuses to run outside a ticket channel", async () => {
    core.findTicketByChannel.mockResolvedValue(null);
    const { i, calls } = interaction("close");
    await handleCommand(ctx(), i);
    expect(JSON.stringify(calls.reply)).toContain("only works inside a modmail channel");
    expect(core.closeTicket).not.toHaveBeenCalled();
  });

  it("/close closes the ticket and tells the customer", async () => {
    const { i, calls } = interaction("close");
    await handleCommand(ctx(), i);
    expect(core.closeTicket).toHaveBeenCalledWith(
      expect.objectContaining({ kind: "discord" }),
      "t1",
    );
    expect(core.postSystemMessage).toHaveBeenCalledWith("w1", "t1", expect.any(String), true);
    expect(JSON.stringify(calls.editReply)).toContain("Thread closed.");
  });

  it("/claim needs a linked dashboard account", async () => {
    db.prisma.user.findUnique.mockResolvedValue(null);
    const { i, calls } = interaction("claim");
    await handleCommand(ctx(), i);
    expect(core.claimTicket).not.toHaveBeenCalled();
    expect(JSON.stringify(calls.reply)).toContain("Link your Discord account");
  });

  it("/note posts an internal, idempotent note", async () => {
    const { i } = interaction("note", { content: "check logs" });
    await handleCommand(ctx(), i);
    expect(core.postStaffMessage).toHaveBeenCalledWith(
      expect.objectContaining({ alias: "Support Team" }),
      "t1",
      expect.objectContaining({
        internal: true,
        idempotencyKey: "discord:int1",
        content: "check logs",
      }),
    );
  });

  it("/priority rejects an unknown level and applies a valid one", async () => {
    const bad = interaction("priority", { level: "bogus" });
    await handleCommand(ctx(), bad.i);
    expect(core.updateTicket).not.toHaveBeenCalled();
    const good = interaction("priority", { level: "HIGH" });
    await handleCommand(ctx(), good.i);
    expect(core.updateTicket).toHaveBeenCalledWith(expect.anything(), "t1", { priority: "HIGH" });
  });

  it("/assign explains when the target has no linked account", async () => {
    db.prisma.user.findUnique
      .mockResolvedValueOnce({ id: "u1", alias: null })
      .mockResolvedValueOnce(null);
    const { i, calls } = interaction("assign", { user: { id: "d2" } });
    await handleCommand(ctx(), i);
    expect(core.assignTicket).not.toHaveBeenCalled();
    expect(JSON.stringify(calls.editReply)).toContain("no linked OpenModmail account");
  });

  it("turns a permission error into a safe message", async () => {
    core.closeTicket.mockRejectedValueOnce(new core.AppError("forbidden", "nope"));
    const { i, calls } = interaction("close");
    await handleCommand(ctx(), i);
    expect(JSON.stringify(calls.editReply)).toContain("don't have permission");
  });
});

describe("staff channel replies", () => {
  const message = (over = {}) => ({
    id: "m1",
    channelId: "c1",
    content: "hello customer",
    member: { id: "d1", displayName: "Mod", guild: { id: "g1" }, roles: { cache: new Map() } },
    attachments: new Map([
      ["a", { url: "https://x/y.png", name: "y.png", contentType: "image/png", size: 5 }],
    ]),
    react: vi.fn(async () => undefined),
    reply: vi.fn(async () => ({ delete: vi.fn(async () => undefined) })),
    ...over,
  });

  it("ignores channels that are not tickets", async () => {
    core.findTicketByChannel.mockResolvedValue(null);
    expect(await handleStaffMessage(ctx(), message() as never)).toBe(false);
    expect(core.postStaffMessage).not.toHaveBeenCalled();
  });

  it("posts the reply with a stable idempotency key and attachments", async () => {
    expect(await handleStaffMessage(ctx(), message() as never)).toBe(true);
    expect(core.postStaffMessage).toHaveBeenCalledWith(
      expect.objectContaining({ alias: "Support Team" }),
      "t1",
      expect.objectContaining({
        source: "DISCORD",
        idempotencyKey: "discord:m1",
        attachments: [expect.objectContaining({ filename: "y.png" })],
      }),
    );
  });

  it("reacts with a cross and explains when the reply is rejected", async () => {
    core.postStaffMessage.mockRejectedValueOnce(new core.AppError("forbidden", "x"));
    const m = message();
    await handleStaffMessage(ctx(), m as never);
    expect(m.react).toHaveBeenCalledWith("❌");
    expect(m.reply).toHaveBeenCalled();
  });
});

describe("ticket channels", () => {
  function guild() {
    const create = vi.fn(async (o: { name: string }) => ({ id: "ch9", name: o.name }));
    return {
      create,
      g: {
        id: "g1",
        members: { me: { id: "bot" } },
        roles: { cache: new Map([["r-staff", {}]]) },
        channels: { create, cache: new Map([["cat1", {}]]) },
      },
    };
  }

  it("creates modmail-<n> under the category, hidden from @everyone and open to staff roles", async () => {
    const { create, g } = guild();
    db.prisma.guildLink.findMany.mockResolvedValue([
      {
        guildId: "g1",
        ticketCategoryId: "cat1",
        roleMappings: { "r-staff": "STAFF", "r-gone": "STAFF" },
      },
    ]);
    const ch = await createTicketChannel(ctx({ guilds: { cache: new Map([["g1", g]]) } }), "t1", 7);
    expect(ch?.id).toBe("ch9");
    const arg = create.mock.calls[0]![0] as {
      name: string;
      type: number;
      parent: string;
      permissionOverwrites: { id: string; allow?: bigint[]; deny?: bigint[] }[];
    };
    expect(arg.name).toBe("modmail-7");
    expect(arg.type).toBe(ChannelType.GuildText);
    expect(arg.parent).toBe("cat1");
    expect(arg.permissionOverwrites.find((o) => o.id === "g1")?.deny).toContain(
      PermissionFlagsBits.ViewChannel,
    );
    const ids = arg.permissionOverwrites.map((o) => o.id);
    expect(ids).toContain("r-staff");
    expect(ids).not.toContain("r-gone"); // roles that no longer exist are skipped
    expect(core.setTicketChannel).toHaveBeenCalledWith("t1", "g1", "ch9");
  });

  it("returns null when no linked guild is available", async () => {
    db.prisma.guildLink.findMany.mockResolvedValue([]);
    expect(await createTicketChannel(ctx({ guilds: { cache: new Map() } }), "t1", 1)).toBeNull();
  });

  it("closing removes SendMessages for staff roles and renames; reopening restores both", async () => {
    db.prisma.guildLink.findUnique.mockResolvedValue({ roleMappings: { "r-staff": "STAFF" } });
    const edit = vi.fn(async () => undefined);
    const setName = vi.fn(async (...args: [string]) => void args);
    const ch = {
      guild: { id: "g1", roles: { cache: new Map([["r-staff", {}]]) } },
      permissionOverwrites: { edit },
      setName,
    };
    await setChannelClosed(ch as never, 7, true);
    expect(edit).toHaveBeenCalledWith("r-staff", { SendMessages: false });
    expect(setName.mock.calls[0]![0]).not.toBe("modmail-7");
    await setChannelClosed(ch as never, 7, false);
    expect(edit).toHaveBeenLastCalledWith("r-staff", { SendMessages: true });
    expect(setName).toHaveBeenLastCalledWith("modmail-7");
  });
});

describe("bot status (RPC)", () => {
  it("sets a custom status with live placeholders", async () => {
    db.prisma.workspace.findUnique.mockResolvedValue({
      settings: { botStatus: { state: "dnd", activity: "custom", text: "{open} open · DM me" } },
    });
    const setPresence = vi.fn();
    await applyStatus(
      ctx({
        isReady: () => true,
        guilds: { cache: new Map([["g1", {}]]) },
        user: { setPresence },
      }),
    );
    expect(setPresence).toHaveBeenCalledWith({
      status: "dnd",
      activities: [{ name: "Custom Status", type: ActivityType.Custom, state: "4 open · DM me" }],
    });
  });

  it("clears the activity when the text is empty and does nothing before ready", async () => {
    db.prisma.workspace.findUnique.mockResolvedValue({
      settings: { botStatus: { state: "online", activity: "playing", text: "" } },
    });
    const setPresence = vi.fn();
    const client = { isReady: () => true, guilds: { cache: new Map() }, user: { setPresence } };
    await applyStatus(ctx(client));
    expect(setPresence.mock.calls[0]![0].activities).toEqual([]);
    setPresence.mockClear();
    await applyStatus(ctx({ ...client, isReady: () => false }));
    expect(setPresence).not.toHaveBeenCalled();
  });
});
