import { z } from "zod";
import {
  categories,
  reasons,
  lines,
  type Person,
  type Conversation,
} from "../shared/live";
export const root = "https://api.lunivo.q7apps.online";
export const key = z.string().regex(/^[A-Za-z0-9_-]{1,96}$/);
const email = z.email().max(254),
  code = z.string().regex(/^\d{6}$/),
  password = z.string().min(1).max(128);
export const input = z.discriminatedUnion("action", [
  z.object({ action: z.literal("login"), email, password }),
  z.object({ action: z.literal("start"), email }),
  z.object({ action: z.literal("verify"), email, code }),
  z.object({
    action: z.literal("signup"),
    email,
    code,
    password: password.min(8),
  }),
  z.object({ action: z.literal("forgot"), email }),
  z.object({ action: z.literal("check"), email, code }),
  z.object({
    action: z.literal("reset"),
    email,
    code,
    password: password.min(8),
  }),
  z.object({ action: z.literal("sections") }),
  z.object({ action: z.literal("character"), id: key }),
  z.object({
    action: z.literal("user"),
    id: key,
    cursor: z.string().max(512).optional(),
  }),
  z
    .object({
      action: z.literal("report"),
      kind: z.enum(["message", "character", "user"]),
      id: key,
      chat: key.optional(),
      cursor: key.optional(),
      reason: z.string().max(40),
      text: z.string().trim().max(1000),
    })
    .refine(
      (v) =>
        reasons[v.kind].some((r) => v.reason === r) &&
        (v.reason !== "other" || !!v.text) &&
        (v.kind !== "message" || !!v.chat),
    ),
  z.object({ action: z.literal("guest") }),
  z.object({ action: z.literal("logout") }),
  z.object({
    action: z.literal("directory"),
    popular: z.boolean().optional(),
    category: z.enum([...categories, "trending", "most_popular"]).optional(),
    query: z.string().trim().max(50),
    cursor: z
      .string()
      .regex(/^\d{1,8}$/)
      .optional(),
  }),
  z.object({ action: z.literal("recents") }),
  z.object({ action: z.literal("open"), character: key }),
  z.object({ action: z.literal("history"), chat: key, cursor: key.optional() }),
  z.object({
    action: z.literal("send"),
    chat: key,
    text: z.string().trim().min(1).max(1000),
  }),

  z.object({ action: z.literal("stream"), chat: key, message: key }),
]);
export const session = z.object({
  userLoginInfo: z.object({ id: key, sessionToken: z.string().min(1) }),
  userPrivateInfo: z.object({ isGuest: z.boolean() }),
  userDto: z.object({ username: z.string() }),
  limits: z
    .object({
      hasSubscription: z.boolean().default(false),
      limitUntil: z.string().nullish(),
    })
    .nullish(),
});
export function profile(data: z.infer<typeof session>, mode: string) {
  const subscriber = !!data.limits?.hasSubscription;
  return {
    username: data.userDto.username,
    subscriber,
    guest: data.userPrivateInfo.isGuest,
    canChat:
      mode === "guests" ||
      (!data.userPrivateInfo.isGuest && (mode === "accounts" || subscriber)),
  };
}
export const character = z.object({
  id: key,
  visibility: z.number(),
  name: z.string(),
  category: z.string(),
  description: z.string(),
  picUrl: z.string().nullish(),
  picUrlThumbnail: z.string().nullish(),
  cover: z.string().nullish(),
  totalMessages: z.number().optional(),
  totalChats: z.number().optional(),
  author: z.object({ id: key, username: z.string() }).optional(),
  initialMessage: z.string().nullish(),
});
function picture(path?: string | null) {
  if (!path) return "";
  try {
    const url = new URL(path, root);
    if (
      ![root, "https://api.lumachat.q7apps.online"].includes(url.origin) ||
      !/^\/images\/[\w.-]+\.(?:webp|jpe?g|png)$/i.test(url.pathname)
    )
      return "";
    return root + url.pathname;
  } catch {
    return "";
  }
}
export function person(c: z.infer<typeof character>): Person {
  const cover = c.cover || "";
  return {
    id: c.id,
    name: c.name,
    code: c.category,
    messages: c.totalMessages,
    chats: c.totalChats,
    author: c.author,
    intro: c.initialMessage || undefined,
    full: picture(c.picUrl) || undefined,
    category: c.category.replaceAll("_", " "),
    description: c.description,
    picture: picture(c.picUrlThumbnail) || picture(c.picUrl),
    scene: /^\d{1,3}$/.test(cover)
      ? root + "/chat-covers/" + cover + ".webp"
      : picture(cover) || "/scenes/nyla.webp",
  };
}
export const shelves = z.object({
  sections: z.array(
    z.object({ key: z.string(), characters: z.array(character) }),
  ),
});
export async function creator(id: string, token: string, cursor?: string) {
  const params = new URLSearchParams({ visibility: "0", size: "24" });
  if (cursor) params.set("cursor", cursor);
  const base = "/users/" + id;
  const [info, details, people] = await Promise.all([
    json(base, token),
    json(base + "/details", token),
    json(base + "/characters?" + params, token),
  ]);
  const user = z
    .object({
      id: key,
      username: z.string(),
      name: z.string().nullish(),
      profilePicUrlThumbnail: z.string().nullish(),
    })
    .parse(info);
  const more = z
    .object({
      id: key,
      bio: z.string().nullish(),
      followersCount: z.number().optional(),
    })
    .parse(details);
  if (user.id !== id || more.id !== id) throw new UpstreamError(404);
  const list = z
    .object({
      characters: z.array(character),
      nextCursor: z.string().nullish(),
    })
    .parse(people);
  return {
    id,
    username: user.username,
    name: user.name || user.username,
    picture: picture(user.profilePicUrlThumbnail),
    bio: more.bio || "",
    followers: more.followersCount || 0,
    characters: list.characters
      .filter((c) => c.visibility === 0 && c.author?.id === id)
      .map(person),
    nextCursor: list.nextCursor,
  };
}
export const directory = z.object({
  items: z.array(character),
  nextCursor: z.string().nullish(),
});
export const direct = z.object({
  id: key,
  chatType: z.literal("direct"),
  createdAt: z.string(),
  characters: z.array(character).length(1),
});
const latest = z.object({ createdAt: z.string() });
const updates = z.object({
  chatUpdatedResponse: z
    .object({ chat: z.unknown(), isChatDeleted: z.boolean() })
    .nullish(),
  messageListUpdatedResponse: z
    .object({ newMessages: z.array(latest) })
    .nullish(),
});
export function recents(data: unknown): Conversation[] {
  const rows = z.object({ chatSyncResponses: z.array(updates) }).parse(data);
  return rows.chatSyncResponses
    .flatMap((r) => {
      const info = r.chatUpdatedResponse,
        parsed = direct.safeParse(info?.chat);
      if (!info || info.isChatDeleted || !parsed.success) return [];
      const chat = parsed.data;
      const updated = (r.messageListUpdatedResponse?.newMessages || []).reduce(
        (a, b) => (a > b.createdAt ? a : b.createdAt),
        chat.createdAt,
      );
      return [{ id: chat.id, person: person(chat.characters[0]!), updated }];
    })
    .sort((a, b) => b.updated.localeCompare(a.updated));
}
export const created = z.object({
  isSuccess: z.literal(true),
  chatSyncResponse: z.object({ chatId: key }),
});
export const historyPage = z.object({
  messages: z.array(
    z.object({
      id: key,
      chatId: key,
      createdAt: z.string().optional(),
      text: z.string(),
      isFromUser: z.boolean(),
      isCompleted: z.boolean(),
      isFailedCompleting: z.boolean(),
      isImage: z.boolean().optional(),
      imageUrl: z.string().nullish(),
    }),
  ),
  nextCursor: key.nullish(),
});
// The database returns newest first. ISO_INSTANT can omit any trailing
// group of fractional digits, so normalize precision before ordering rows.
export function orderedHistory(
  page: z.infer<typeof historyPage>,
  cursor?: string,
) {
  const time = (stamp: string) =>
    stamp.replace(
      /(?:\.(\d+))?Z$/,
      (_, fraction = "") => "." + fraction.padEnd(9, "0") + "Z",
    );
  const rows = [...page.messages].reverse();
  if (rows.every((m) => m.createdAt)) {
    rows.sort(
      (a, b) =>
        time(a.createdAt!).localeCompare(time(b.createdAt!)) ||
        Number(b.isFromUser) - Number(a.isFromUser),
    );
  }
  const unique = new Map(
    rows.map(({ createdAt: _createdAt, imageUrl, ...message }) => [
      message.id,
      { ...message, image: picture(imageUrl) || undefined, cursor },
    ]),
  );
  return { nextCursor: page.nextCursor, messages: [...unique.values()] };
}
export const sent = z.object({ isSuccess: z.boolean() });
const frame = z.object({
  chunk: z.string(),
  isComplete: z.boolean(),
  isFailed: z.boolean(),
});
// Ktor emits the entire draft on each update, including on reconnection.
// Exclude the nested sync response, provider diagnostics and other private fields.
export async function* events(body: ReadableStream<Uint8Array>) {
  for await (const row of lines(body)) {
    if (!row.startsWith("data:")) continue;
    const update = frame.parse(JSON.parse(row.slice(5)));
    yield update;
    if (update.isFailed || update.isComplete) return;
  }
  throw Error("Interrupted response");
}
export class UpstreamError extends Error {
  constructor(public status: number) {
    super("Request failed");
  }
}
export async function call(
  path: string,
  token?: string,
  body?: object,
  stream = false,
  signal?: AbortSignal,
) {
  const timeout = AbortSignal.timeout(stream ? 190000 : 20000);
  const response = await fetch(root + path, {
    method: body ? "POST" : "GET",
    redirect: "error",
    cache: "no-store",
    signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
    headers: {
      ...(body ? { "Content-Type": "application/json" } : {}),
      ...(token ? { Authorization: "Bearer " + token } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  if (!response.ok) throw new UpstreamError(response.status);
  return response;
}
export async function json(
  path: string,
  token?: string,
  body?: object,
): Promise<unknown> {
  const result = await (await call(path, token, body)).json();
  if (result.status !== 200) throw new UpstreamError(502);
  return result.data;
}
