import type { Context } from "hono";
import { html } from "hono/html";
import type { EventDetails } from "../shared/contract.ts";
import { ApiError } from "./http.ts";
import type { App } from "./http.ts";
import { loadEvent } from "./store.ts";

type Preview = { event: EventDetails; hostName: string };

async function findPreview(db: D1Database, eventId: string): Promise<Preview | null> {
  try {
    const { event, participants } = await loadEvent(db, eventId, null);
    return { event, hostName: participants.find((p) => p.isHost)?.name ?? "The host" };
  } catch (error) {
    if (error instanceof ApiError && error.code === "not_found") return null;
    throw error;
  }
}

/** Serves the app with the event's title and host in its link preview. */
export async function eventPage(c: Context<App>): Promise<Response> {
  const preview = await findPreview(c.env.DB, c.req.param("id") ?? "");
  // These headers include the ones in public/_headers, such as the Content Security Policy.
  const { body, headers } = await c.env.ASSETS.fetch(new URL("/", c.req.url));
  const response = new Response(body, { headers, status: preview ? 200 : 404 });
  response.headers.set("Cache-Control", "no-store");
  response.headers.delete("ETag"); // It belongs to the page before it was rewritten.

  const rewriter = new HTMLRewriter().on("head", {
    element(head) {
      head.append('<meta name="robots" content="noindex">', { html: true });
    },
  });
  if (!preview) return rewriter.transform(response);

  const title = `${preview.event.title} · Cally`;
  const description = `${preview.hostName} is finding a date. Say when you can make it.`;
  // The html helper escapes every value.
  const tags = String(
    await html`<meta name="description" content="${description}" />
      <meta property="og:title" content="${title}" />
      <meta property="og:description" content="${description}" />`,
  );
  const replaced = ["description", "og:title", "og:description"]
    .flatMap((name) => [`meta[name="${name}"]`, `meta[property="${name}"]`])
    .join(", ");
  return rewriter
    .on("title", { element: (element) => void element.setInnerContent(title) })
    .on(replaced, { element: (element) => void element.remove() })
    .on("head", { element: (head) => void head.append(tags, { html: true }) })
    .transform(response);
}
