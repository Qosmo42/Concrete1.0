import { quotaClient } from "../guest";
import {
  call,
  json,
  character,
  directory,
  creator,
  shelves,
  person,
  direct,
  historyPage,
  orderedHistory,
  session,
  profile,
  recents,
  created,
  sent,
  input,
  events,
  UpstreamError,
} from "../lunivo";

const cookie = "__Host-lunivo";
const options = {
  httpOnly: true,
  secure: true,
  sameSite: "strict",
  path: "/",
} as const;
export default defineEventHandler(async (event) => {
  setResponseHeaders(event, {
    "Cache-Control": "private, no-store",
    "X-Content-Type-Options": "nosniff",
  });
  function fail(status: number): never {
    throw createError({
      statusCode: status,
      statusMessage: "Lunivo request failed",
    });
  }
  const mode = useRuntimeConfig(event).lunivoMode || "";
  const enabled =
    ["guests", "accounts", "subscribers"].includes(mode) &&
    !!useRuntimeConfig(event).lunivoOrigin;
  const guests =
    enabled &&
    mode === "guests" &&
    (process.env.WEB_GUEST_KEY?.length ?? 0) >= 32;
  const site = { enabled, guests };
  const quota = () => quotaClient(getHeader(event, "x-vercel-forwarded-for"));
  const token = getCookie(event, cookie);
  const method = getMethod(event);
  if (!enabled) return method === "GET" ? { enabled: false } : fail(404);
  if (method === "GET" && !token) return site;
  if (method !== "GET" && method !== "POST") fail(405);
  if (
    method === "POST" &&
    (getHeader(event, "origin") !== useRuntimeConfig(event).lunivoOrigin ||
      getHeader(event, "x-lunivo") !== "1" ||
      getHeader(event, "content-type") !== "application/json")
  )
    fail(403);
  if (Number(getHeader(event, "content-length")) > 12000) fail(413);
  const clear = () => deleteCookie(event, cookie, options);
  const me = async () => session.parse(await json("/auth/me", token));
  // A mistyped password is also a 401 and must not end the guest session.
  let entering = false;
  try {
    if (method === "GET") {
      const user = await me();
      if (user.userPrivateInfo.isGuest && !guests) {
        clear();
        return site;
      }
      return {
        ...site,
        profile: {
          ...profile(user, mode),
          quota: user.userPrivateInfo.isGuest
            ? await quota()(token!, false)
            : undefined,
        },
      };
    }
    const raw = await readRawBody(event);
    if (!raw || raw.length > 12000) fail(400);
    const parsed = input.safeParse(JSON.parse(raw));
    if (!parsed.success) fail(400);
    const data = parsed.data;
    if (data.action === "guest") {
      if (!guests) fail(403);
      if (token) fail(409);
      const check = quota();
      const user = session.parse(
        await json("/auth/guest", undefined, { deviceId: crypto.randomUUID() }),
      );
      if (!user.userPrivateInfo.isGuest) fail(502);
      const guestToken = user.userLoginInfo.sessionToken;
      setCookie(event, cookie, guestToken, {
        ...options,
        maxAge: 30 * 24 * 60 * 60,
      });
      return {
        profile: {
          ...profile(user, mode),
          quota: await check(guestToken, false),
        },
      };
    }
    if (data.action === "logout") {
      clear();
      if (token) await json("/auth/logout", token, {});
      return { ok: true };
    }
    if (
      data.action === "login" ||
      data.action === "signup" ||
      data.action === "start" ||
      data.action === "verify" ||
      data.action === "forgot" ||
      data.action === "check" ||
      data.action === "reset"
    ) {
      entering = true;
      const { action, ...credentials } = data;
      const step = {
        start: "signup/start",
        verify: "signup/verify",
        forgot: "forgot-password",
        check: "reset/verify",
        reset: "reset-password",
        signup: "signup/complete",
        login: "login",
      }[action];
      if (action === "reset") {
        const { email, code, password } = data;
        await json("/auth/email/" + step, undefined, {
          email,
          code,
          newPassword: password,
        });
      } else if (action !== "login" && action !== "signup") {
        await json("/auth/email/" + step, undefined, credentials);
        return { ok: true };
      }
      const entry =
        action === "signup"
          ? credentials
          : {
              email: data.email,
              password: "password" in data ? data.password : "",
            };
      const user = session.parse(
        await json(
          "/auth/email/" + (action === "signup" ? step : "login"),
          undefined,
          { ...entry, deviceId: crypto.randomUUID() },
        ),
      );
      if (user.userPrivateInfo.isGuest) fail(403);
      // A browser restart shouldn't sign people out of their own account.
      setCookie(event, cookie, user.userLoginInfo.sessionToken, {
        ...options,
        maxAge: 60 * 24 * 60 * 60,
      });
      return { profile: profile(user, mode) };
    }
    if (!token) fail(401);
    const user = await me();
    if (
      !profile(user, mode).canChat ||
      (user.userPrivateInfo.isGuest && !guests)
    )
      fail(403);
    const reserve = () =>
      user.userPrivateInfo.isGuest ? quota()(token!, true) : undefined;
    if (data.action === "sections") {
      const result = shelves.parse(
        await json("/characters/discover-sections?limit=12", token),
      );
      return result.sections.map((s) => ({
        key: s.key,
        items: s.characters.filter((c) => c.visibility === 0).map(person),
      }));
    }
    if (data.action === "character") {
      const c = character.parse(await json("/characters/" + data.id, token));
      if (c.id !== data.id || c.visibility !== 0) fail(404);
      return person(c);
    }
    if (data.action === "user")
      return await creator(data.id, token!, data.cursor);
    if (data.action === "report") {
      const { id, kind, reason, text } = data;
      if (kind === "message") {
        const rows = historyPage.parse(
          await json(
            "/chats/" +
              data.chat +
              "/messages?size=50" +
              (data.cursor ? "&cursor=" + data.cursor : ""),
            token,
          ),
        );
        if (
          !rows.messages.some(
            (m) => m.id === id && m.chatId === data.chat && !m.isFromUser,
          )
        )
          fail(403);
      }
      if (kind === "character") {
        const c = character.parse(await json("/characters/" + id, token));
        if (c.id !== id || c.visibility !== 0) fail(404);
      }
      if (kind === "user") {
        if (id === user.userLoginInfo.id) fail(403);
        await json("/users/" + id, token);
      }
      const base = {
        message: "/chats/messages/",
        character: "/characters/",
        user: "/users/",
      }[kind];
      await json(base + id + "/report", token, { reason, text });
      return { ok: true };
    }
    if (data.action === "directory") {
      const query = new URLSearchParams({
        size: "24",
        deviceId: "web-" + user.userLoginInfo.id,
        cursor: data.cursor || "0",
      });
      const path = data.query
        ? "search"
        : "category/" +
          (data.category || (data.popular ? "most_popular" : "trending"));
      if (data.query) query.set("searchQuery", data.query);
      const result = directory.parse(
        await json("/characters/" + path + "?" + query, token),
      );
      return {
        items: result.items.filter((c) => c.visibility === 0).map(person),
        nextCursor: result.nextCursor,
      };
    }
    if (data.action === "recents")
      return recents(
        await json("/chats/sync", token, { chatSyncRequests: [] }),
      );
    if (data.action === "open") {
      // Ask the server for access before opening a direct conversation.
      const c = character.parse(
        await json("/characters/" + data.character, token),
      );
      if (c.id !== data.character || c.visibility !== 0) fail(404);
      const result = created.parse(
        await json("/chats/new", token, {
          chatId: crypto.randomUUID(),
          characterIds: [c.id],
        }),
      );
      return {
        id: result.chatSyncResponse.chatId,
        person: { ...person(c), intro: c.initialMessage || "" },
        updated: new Date().toISOString(),
      };
    }
    const path = "/chats/" + data.chat;
    if (data.action === "history") {
      const rows = historyPage.parse(
        await json(
          path +
            "/messages?size=50" +
            (data.cursor ? "&cursor=" + data.cursor : ""),
          token,
        ),
      );
      if (rows.messages.some((m) => m.chatId !== data.chat)) fail(502);
      return orderedHistory(rows, data.cursor);
    }
    const chat = direct.parse(await json(path, token));
    if (chat.id !== data.chat) fail(403);
    const sync = {
      chatId: data.chat,
      lastChatSyncTimestamp: new Date().toISOString(),
      lastMessagesSyncTimestamp: new Date().toISOString(),
    };
    if (data.action === "send") {
      if (user.limits?.limitUntil) fail(429);
      const allowance = await reserve();
      const message = crypto.randomUUID(),
        mine = crypto.randomUUID();
      const result = sent.parse(
        await json(path + "/messages", token, {
          userMessage: { id: mine, text: data.text },
          characterMessage: {
            id: message,
            characterId: chat.characters[0]!.id,
          },
          chatSyncRequest: sync,
        }),
      );
      if (!result.isSuccess) fail(429);
      return { message, mine, quota: allowance };
    }
    // Only the latest assistant turn can be reattached.
    const last = orderedHistory(
      historyPage.parse(await json(path + "/messages?size=2", token)),
    ).messages.at(-1);
    if (
      !last ||
      last.chatId !== data.chat ||
      last.id !== data.message ||
      last.isFromUser ||
      last.isImage
    )
      fail(409);
    const endpoint = path + "/messages/" + data.message;
    const ctl = new AbortController();
    event.node.res.once("close", () => ctl.abort());
    const response = await call(
      endpoint + "/stream",
      token,
      { chatSyncRequest: sync },
      true,
      ctl.signal,
    );
    if (
      !response.body ||
      !response.headers.get("content-type")?.includes("text/event-stream")
    )
      fail(502);
    const iterator = events(response.body);
    setResponseHeaders(event, {
      "Content-Type": "application/x-ndjson; charset=utf-8",
      "Cache-Control": "private, no-store, no-transform",
      "X-Accel-Buffering": "no",
    });
    const encoder = new TextEncoder();
    return sendStream(
      event,
      new ReadableStream({
        async pull(sink) {
          try {
            const part = await iterator.next();
            if (part.done) sink.close();
            else
              sink.enqueue(encoder.encode(JSON.stringify(part.value) + "\n"));
          } catch {
            ctl.abort();
            sink.close();
          }
        },
        cancel() {
          ctl.abort();
        },
      }),
    );
  } catch (error) {
    if (error instanceof UpstreamError) {
      if (error.status === 401 && !entering) {
        clear();
        if (method === "GET") return site;
      }
      fail(
        [400, 401, 403, 404, 409, 429].includes(error.status)
          ? error.status
          : 502,
      );
    }
    if (error instanceof SyntaxError) fail(400);
    if (isError(error)) throw error;
    fail(502);
  }
});
