import { timingSafeEqual } from "node:crypto";
import { Actor, ActorKind } from "@agent-board/contracts";

/** Header names clients use to say who they are. Shown in the history log. */
export const ACTOR_KIND_HEADER = "x-actor-kind";
export const ACTOR_NAME_HEADER = "x-actor-name";

type HeaderGetter = (name: string) => string | undefined;

/**
 * Works out who is making a request. Requests without headers count as agents named after
 * their user agent, so a script is never mistaken for a person.
 */
export function actorFromHeaders(get: HeaderGetter, forcedKind?: ActorKind): Actor {
  const kindHeader = ActorKind.safeParse(get(ACTOR_KIND_HEADER));
  const kind = forcedKind ?? (kindHeader.success ? kindHeader.data : "agent");
  const name = get(ACTOR_NAME_HEADER)?.trim() || userAgentName(get("user-agent")) || kind;
  const parsed = Actor.safeParse({ kind, name: name.slice(0, 80) });
  return parsed.success ? parsed.data : { kind, name: kind };
}

function userAgentName(userAgent: string | undefined): string | undefined {
  const product = userAgent?.split(/[\s/]/)[0]?.trim();
  return product || undefined;
}

/** Checks a bearer token (or `?token=` for EventSource) in constant time. */
export function isAuthorized(
  expected: string | undefined,
  authorization: string | undefined,
  queryToken: string | null,
): boolean {
  if (!expected) return true;
  const bearer = authorization?.match(/^Bearer\s+(.+)$/i)?.[1];
  const provided = bearer ?? queryToken ?? "";
  const a = Buffer.from(provided);
  const b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}
