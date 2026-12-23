import { readFileSync, mkdirSync, writeFileSync, copyFileSync } from "node:fs";
import { createElement } from "react";
import { renderToString } from "react-dom/server";
import { App, routes } from "./node_modules/.atlas-ssr/App.js";
import { releases } from "./releases.mjs";
const origin = "https://codeatlas.internetkid.me";
const shell = readFileSync("dist/index.html", "utf8");
const escape = (s) =>
  s
    .replaceAll("&", "&amp;")
    .replaceAll('"', "&quot;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;");
const token = process.env.CLOUDFLARE_WEB_ANALYTICS_TOKEN;
const verification = process.env.GOOGLE_SITE_VERIFICATION;
if (token && !/^[a-f0-9]{32}$/i.test(token))
  throw Error("Invalid Web Analytics site token");
if (verification && !/^[a-zA-Z0-9_-]+$/.test(verification))
  throw Error("Invalid verification value");
for (const [url, page] of Object.entries(routes)) {
  const title = escape(page.title + (url === "/" ? "" : " · CodeAtlas"));
  const description = escape(page.description);
  const canonical = origin + url;
  const json = {
    "@context": "https://schema.org",
    "@type":
      url === "/"
        ? "SoftwareApplication"
        : url.startsWith("/docs/")
          ? "TechArticle"
          : "WebPage",
    name: page.title,
    url: canonical,
    description: page.description,
    ...(url === "/"
      ? {
          applicationCategory: "DeveloperApplication",
          operatingSystem: "Windows, macOS, Linux",
          softwareVersion: releases()[0].tag.slice(1),
          offers: { "@type": "Offer", price: "0", priceCurrency: "USD" },
          downloadUrl: "https://www.npmjs.com/package/@internet-kid/codeatlas",
          license: origin + "/license/",
        }
      : {}),
  };
  const head = `<title>${title}</title>
<meta name="description" content="${description}">
<link rel="canonical" href="${canonical}">
<meta property="og:type" content="website">
<meta property="og:site_name" content="CodeAtlas">
<meta property="og:title" content="${title}">
<meta property="og:description" content="${description}">
<meta property="og:url" content="${canonical}">
<meta property="og:image" content="${origin}/social.png">
<meta property="og:image:alt" content="CodeAtlas maps a TypeScript import chain">
<meta name="twitter:card" content="summary_large_image">
<meta name="twitter:title" content="${title}">
<meta name="twitter:description" content="${description}">
<meta name="twitter:image" content="${origin}/social.png">
<script type="application/ld+json">${JSON.stringify(json).replaceAll("<", "\\u003c")}</script>
${verification ? `<meta name="google-site-verification" content="${verification}">` : ""}
${token ? `<script defer src="https://static.cloudflareinsights.com/beacon.min.js" data-cf-beacon='{"token":"${token}"}'></script>` : ""}`;
  const html = renderToString(createElement(App, { url }));
  mkdirSync("dist" + url, { recursive: true });
  writeFileSync(
    "dist" + url + "index.html",
    shell
      .replace("<title>CodeAtlas</title>", () => head)
      .replace(
        '<div id="root"></div>',
        () => '<div id="root">' + html + "</div>",
      ),
  );
}
writeFileSync(
  "dist/sitemap.xml",
  '<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n' +
    Object.keys(routes)
      .map((u) => "<url><loc>" + escape(origin + u) + "</loc></url>")
      .join("\n") +
    "\n</urlset>",
);
writeFileSync(
  "dist/robots.txt",
  "User-agent: *\nAllow: /\n\nUser-agent: ClaudeBot\nUser-agent: Claude-Web\nUser-agent: Claude-SearchBot\nUser-agent: Claude-User\nDisallow: /\n\nSitemap: " +
    origin +
    "/sitemap.xml\n",
);
writeFileSync(
  "dist/404.html",
  '<html lang="en"><title>Page not found · CodeAtlas</title><meta name="robots" content="noindex"><main><h1>Page not found</h1><a href="/">Return to CodeAtlas</a></main></html>',
);
copyFileSync("../LICENSE", "dist/LICENSE.txt");
console.log("Generated", Object.keys(routes).length, "static pages");
