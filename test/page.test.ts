import { expect, it } from "vitest";
import { call, create, view } from "./client.ts";

it("puts the event's title and host in the link preview", async () => {
  const { eventId } = await create({ title: "Summer picnic", hostName: "Ada" });
  const response = await call("GET", `/e/${eventId}`);
  const page = await response.text();
  expect(response.status).toBe(200);
  expect(page).toContain("<title>Summer picnic · Cally</title>");
  expect(page).toMatch(/<meta property="og:title" content="Summer picnic · Cally"/);
  expect(page).toMatch(/<meta property="og:description" content="Ada is finding a date/);
  expect(page).toContain('<meta name="robots" content="noindex">');
  expect(page.match(/name="description"/g)).toHaveLength(1);
});

it.each(["/", "/new", "/e/nope"])("gives the preview at %s an absolute image", async (path) => {
  const page = await (await call("GET", path)).text();
  expect(page).toContain('<meta property="og:image" content="https://cally.test/og.png"');
  expect(page).toContain('<meta name="twitter:card" content="summary_large_image"');
});

it("keeps the image and one of each preview tag on an event page", async () => {
  const { eventId } = await create();
  const page = await (await call("GET", `/e/${eventId}`)).text();
  expect(page).toContain('content="https://cally.test/og.png"');
  for (const tag of ["og:type", "og:site_name", "og:title", "og:description", "og:image"]) {
    expect(page.match(new RegExp(`property="${tag}"`, "g"))).toHaveLength(1);
  }
});

it("sends private, uncached pages with the headers of the static app", async () => {
  const { eventId } = await create();
  const { headers } = await call("GET", `/e/${eventId}`);
  expect(headers.get("Cache-Control")).toBe("no-store");
  expect(headers.get("Referrer-Policy")).toBe("no-referrer");
  expect(headers.get("X-From-Headers-File")).toBe("yes");
  expect(headers.get("ETag")).toBeNull();
});

it("escapes HTML in the title and the host's name", async () => {
  const title = `</title><script>alert("1")</script>&amp;`;
  const hostName = `"><img src=x onerror='a'>`;
  const { eventId } = await create({ title, hostName });
  const page = await (await call("GET", `/e/${eventId}`)).text();
  expect(page).not.toContain("<script>");
  expect(page).not.toContain("<img");
  expect(page).toContain("<title>&lt;/title&gt;&lt;script&gt;");
  expect(page).toContain("&amp;amp;");
  expect(page).toContain('content="&quot;&gt;&lt;img src=x onerror=&#39;a&#39;&gt; is finding');
  // The API returns the text as it was typed.
  expect((await view(eventId)).event.title).toBe(title);
});

it.each(["/e/nope", "/e/", "/e/a/b"])("serves the app at %s as not found", async (path) => {
  const response = await call("GET", path);
  const page = await response.text();
  expect(response.status).toBe(404);
  expect(page).toMatch(/<title>Cally\b/);
  expect(page).toContain("noindex");
});

it.each([
  ["GET", "/"],
  ["GET", "/new?from=chat"],
  ["GET", "/e/abc"],
  ["POST", "/api/events"],
])("sends http to https for %s %s", async (method, path) => {
  const response = await call(method, path, { scheme: "http" });
  expect(response.status).toBe(308);
  expect(response.headers.get("Location")).toBe(`https://cally.test${path}`);
});

it.each(["/", "/new", "/nowhere", "/api/nowhere"])(
  "asks for https from now on at %s",
  async (path) => {
    const { headers } = await call("GET", path);
    expect(headers.get("Strict-Transport-Security")).toBe("max-age=31536000");
  },
);

it("answers an unknown API path as the API, not with the app", async () => {
  const response = await call("GET", "/api/nowhere");
  expect(response.status).toBe(404);
  expect(await response.json()).toMatchObject({ error: { code: "not_found" } });
});
