import { Hono } from "hono";
import { routePath } from "hono/route";
import { api } from "./api.ts";
import { ApiError, errorResponse } from "./http.ts";
import type { App } from "./http.ts";
import { eventPage } from "./page.ts";

const app = new Hono<App>({ strict: false });

app.use(async (c, next) => {
  // Set by Cloudflare's network, so local servers, which have no https, are left alone.
  if (/"scheme":\s*"http"/.test(c.req.header("CF-Visitor") ?? "")) {
    const url = new URL(c.req.url);
    url.protocol = "https:";
    return c.redirect(url.href, 308);
  }
  await next();
  if (c.res.headers.get("Content-Type")?.startsWith("text/html")) {
    // Link previews need an absolute image address, and this keeps it right on any domain.
    c.res = new HTMLRewriter()
      .on('meta[property="og:image"]', {
        element(meta) {
          meta.setAttribute("content", new URL(meta.getAttribute("content") ?? "", c.req.url).href);
        },
      })
      .transform(c.res);
  }
  c.res.headers.set("Strict-Transport-Security", "max-age=31536000");
  c.res.headers.set("Referrer-Policy", "no-referrer");
  c.res.headers.set("X-Content-Type-Options", "nosniff");
});

app.route("/api", api);
app.all("/api/*", (c) => c.notFound()); // Otherwise the app below would answer.
app.on("GET", ["/e/:id", "/e/*"], eventPage);

app.get("*", async (c) => {
  const page = await c.env.ASSETS.fetch(c.req.raw);
  return new Response(page.body, page); // A copy, because fetched headers cannot be changed.
});

app.notFound((c) => errorResponse(c, new ApiError("not_found", "Not found.")));

app.onError((error, c) => {
  if (error instanceof ApiError) return errorResponse(c, error);
  // The route pattern, not the path: links are private. Never log bodies, names or tokens.
  console.error({ operation: `${c.req.method} ${routePath(c)}`, error: error.stack });
  return errorResponse(c, new ApiError("internal", "Something went wrong. Try again."));
});

export default app;
