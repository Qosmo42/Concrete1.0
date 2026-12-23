import { afterEach, expect, test, vi } from "vitest";
import {
  events,
  input,
  person,
  profile,
  recents,
  session,
} from "../server/lunivo";
import { networkGroup, quotaClient } from "../server/guest";

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

const account = {
  userLoginInfo: { sessionToken: "private", id: "abc" },
  userPrivateInfo: { isGuest: true },
  userDto: { username: "Reader" },
};
const c = {
  id: "author",
  category: "drama",
  visibility: 0,
  name: "Reader",
  description: "A test",
};
test("guest status is established by Ktor and cannot unlock account-only deployments", () => {
  const data = session.parse(account);
  expect(profile(data, "accounts").canChat).toBe(false);
  expect(profile(data, "guests")).toEqual({
    username: "Reader",
    subscriber: false,
    guest: true,
    canChat: true,
  });
  expect(input.parse({ action: "guest", deviceId: "caller-supplied" })).toEqual(
    { action: "guest" },
  );
  expect(
    input.safeParse({ action: "send", chat: "../", text: "body" }).success,
  ).toBe(false);
  expect(
    input.safeParse({ action: "send", chat: "room", text: " " }).success,
  ).toBe(false);
});
test("private fields, deleted and group chats stay out of direct recents", () => {
  const chat = {
    id: "c",
    chatType: "direct",
    characters: [c],
    createdAt: "2026-01-01",
  };
  const update = (kind: string, deleted = false) => ({
    chatUpdatedResponse: {
      chat: { ...chat, chatType: kind },
      isChatDeleted: deleted,
    },
    messageListUpdatedResponse: {
      newMessages: [{ createdAt: "2026-05-01", text: "secret" }],
    },
  });
  const result = recents({
    chatSyncResponses: [
      update("group"),
      update("direct", true),
      update("direct"),
    ],
  });
  expect(result).toHaveLength(1);
  expect(result[0]?.updated).toBe("2026-05-01");
  expect(JSON.stringify(result)).not.toContain("secret");
  expect(
    person({ ...c, picUrl: "https://bad.example/images/a.jpg" }).picture,
  ).toBe("");
  expect(
    person({ ...c, picUrl: "https://api.lumachat.q7apps.online/images/a.jpg" })
      .picture,
  ).toBe("https://api.lunivo.q7apps.online/images/a.jpg");
});
test("Ktor snapshots preserve split UTF-8 characters and omit provider diagnostics", async () => {
  const data = ["Привет", "Привет 🌍"]
    .map(
      (chunk, i) =>
        "data: " +
        JSON.stringify({
          chunk,
          isComplete: i === 1,
          isFailed: false,
          imageDebugInfo: "private",
        }) +
        "\r\n\r\n",
    )
    .join("");
  const bytes = new TextEncoder().encode(data);
  const source = new ReadableStream<Uint8Array>({
    start(controller) {
      for (const b of bytes) controller.enqueue(Uint8Array.of(b));
      controller.close();
    },
  });
  const list = [];
  for await (const part of events(source)) list.push(part);
  expect(list).toHaveLength(2);
  expect(list[1]).toEqual({
    chunk: "Привет 🌍",
    isComplete: true,
    isFailed: false,
  });
  await expect(
    events(new Response("data: {}\n").body!).next(),
  ).rejects.toThrow();
});
test("guest networks share a bucket across IPv6 temporary addresses and mapped IPv4", () => {
  expect(networkGroup("2001:db8:0:1::1")).toBe(
    networkGroup("2001:0db8:0000:1:12:34:56:78"),
  );
  expect(networkGroup("2001:db8:0:1::1")).not.toBe(
    networkGroup("2001:db8:0:2::1"),
  );
  expect(networkGroup("::ffff:192.0.2.1")).toBe("192.0.2.1");
  expect(() => networkGroup("192.0.2.3, 10.1.1.1")).toThrow();
});
test("guest reservations fail closed and never forward the visitor address", async () => {
  vi.stubEnv("WEB_GUEST_KEY", crypto.randomUUID());
  vi.stubEnv("VERCEL", "0");
  expect(() => quotaClient("192.0.2.1")).toThrow();
  vi.stubEnv("VERCEL", "1");
  expect(() => quotaClient()).toThrow();
  const api = vi.fn().mockResolvedValue(new Response(null, { status: 429 }));
  vi.stubGlobal("fetch", api);
  await expect(quotaClient("192.0.2.1")("token", true)).rejects.toMatchObject({
    status: 429,
  });
  const body = JSON.parse(api.mock.calls[0]![1].body);
  expect(body).toEqual({
    network: expect.stringMatching(/^[0-9a-f]{64}$/),
    reserve: true,
  });
});
test("report validation follows the target and doesn't accept an arbitrary path", () => {
  const base = {
    action: "report",
    kind: "message",
    id: "msg",
    chat: "chat",
    reason: "poor_quality",
    text: "",
  };
  expect(input.safeParse(base).success).toBe(true);
  for (const change of [
    { kind: "character" },
    { chat: undefined },
    { reason: "other" },
    { reason: "unknown" },
    { text: "z".repeat(1001) },
    { id: "../me" },
  ]) {
    expect(input.safeParse({ ...base, ...change }).success).toBe(false);
  }
});

test("Ktor history is chronological for variable precision timestamps and tied send/reply pairs", async () => {
  const { orderedHistory } = await import("../server/lunivo");
  function message(id: string, stamp: string, isFromUser = false) {
    return {
      id,
      text: id,
      chatId: "room",
      createdAt: "2026-01-02T10:00:00" + stamp + "Z",
      isFromUser,
      isCompleted: true,
      isFailedCompleting: false,
    };
  }
  const rows = [
    message("a", ".336000002"),
    message("b", ".336000001", true),
    message("first", ""),
    message("mine", ".223", true),
    message("reply", ".223"),
    message("mine", ".223", true),
  ];
  const page = orderedHistory({ messages: rows, nextCursor: "c" }, "before");
  expect(page.messages.map((m) => m.id)).toEqual([
    "first",
    "mine",
    "reply",
    "b",
    "a",
  ]);
  expect(page.nextCursor).toBe("c");
  expect(page.messages.every((m) => m.cursor === "before")).toBe(true);
});

test("password reset steps are validated before they reach the service", () => {
  const email = "reader@example.com",
    code = "123456";
  for (const ok of [
    { action: "forgot", email },
    { action: "check", email, code },
    { action: "reset", email, code, password: "long enough" },
  ])
    expect(input.safeParse(ok).success).toBe(true);
  for (const bad of [
    { action: "forgot", email: "reader" },
    { action: "check", email, code: "12" },
    { action: "reset", email, password: "long enough" },
  ])
    expect(input.safeParse(bad).success).toBe(false);
});
test("pictures in a chat only come from the Lunivo image host", async () => {
  const { orderedHistory } = await import("../server/lunivo");
  const base = {
    text: "",
    chatId: "room",
    createdAt: "2026-01-02T10:00:00Z",
    isFromUser: false,
    isCompleted: true,
    isFailedCompleting: false,
    isImage: true,
  };
  const { messages } = orderedHistory({
    messages: [
      {
        ...base,
        id: "ours",
        imageUrl: "https://api.lunivo.q7apps.online/images/a.jpg",
      },
      { ...base, id: "other", imageUrl: "https://bad.example/a.jpg" },
    ],
  });
  const find = (id: string) => messages.find((m) => m.id === id);
  expect(find("ours")?.image).toBe(
    "https://api.lunivo.q7apps.online/images/a.jpg",
  );
  expect(find("other")?.image).toBeFalsy();
  expect(JSON.stringify(messages)).not.toContain("bad.example");
});
