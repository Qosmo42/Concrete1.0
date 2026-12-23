import { ConvexError, type Infer } from "convex/values";
import { env } from "./_generated/server";
import type { route } from "./schema";

export type Route = Infer<typeof route>;

export function localEndpoint() {
  if (!env.LYRIC_BASE_URL) return;
  try {
    const url = new URL(env.LYRIC_BASE_URL);
    if (
      url.protocol === "http:" &&
      ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname) &&
      !url.username &&
      !url.password &&
      !url.search &&
      !url.hash &&
      /^\/v1\/?$/.test(url.pathname)
    )
      return url.origin + "/v1/chat/completions";
  } catch {
    return;
  }
}

export function routes() {
  const list: Route[] = [{ provider: "fixture", model: "scripted" }];
  const local = env.LYRIC_MODEL?.trim();
  const gateway = env.LYRIC_GATEWAY_MODEL?.trim();
  if (local && localEndpoint())
    list.push({ provider: "local-model", model: local });
  if (gateway) list.push({ provider: "gateway", model: gateway });
  return list;
}

export function requireRoute(route: Route) {
  if (
    !routes().some(
      (r) => r.provider === route.provider && r.model === route.model,
    )
  )
    throw new ConvexError("Model unavailable. Reload the workshop.");
}
