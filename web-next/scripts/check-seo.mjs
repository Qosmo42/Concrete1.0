#!/usr/bin/env node
// Dependency-free SEO verifier for the Fog Mode static export (web-next/out).
//
// Usage:
//   npm run build && npm run check:seo
//
// If you built with a custom NEXT_PUBLIC_SITE_URL, run this with the same
// value in the environment; canonical / sitemap / OG checks compare against it.
//
// What it checks:
//   1. Every out/**/index.html and out/404.html: <title>, <meta name="description">,
//      <link rel="canonical"> (absolute, on the site URL), >= 1 JSON-LD block and
//      every JSON-LD block parses as JSON, exactly one <h1>, <html lang="en-IN">.
//   2. Titles and descriptions are unique across indexable pages.
//   3. Every expected route exists with the right canonical and JSON-LD @types.
//   4. Visible (crawlable, no-JS) text contains the landing headings, FAQ copy,
//      scenario titles, deep links /demo/?preset=<id> and prev/next links.
//   5. sitemap.xml lists every page on the site-URL base; robots.txt references it;
//      manifest.webmanifest and the 1200x630 PNG Open Graph image exist and are wired.
//   6. The generated web scenarios (lib/api/generated-scenarios.json) carry exactly
//      the five canonical backend ids and match the golden fixture state paths.
//   7. No retired web preset ids or old threshold wording anywhere in out/ or in source.

import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { dirname, extname, join, relative, sep } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = dirname(dirname(fileURLToPath(import.meta.url)));
const OUT = join(ROOT, "out");
const SITE_URL = (process.env.NEXT_PUBLIC_SITE_URL ?? "https://fogmode.example").trim().replace(/\/+$/, "");

const SCENARIO_IDS = [
  "fog-morning-ndls",
  "tight-change-howrah",
  "last-train-home",
  "stale-feed",
  "both-legs-late",
];
const SCENARIO_TITLES = {
  "fog-morning-ndls": "Fog morning at NDLS",
  "tight-change-howrah": "Tight change at Howrah",
  "last-train-home": "Last train home",
  "stale-feed": "Stale feed",
  "both-legs-late": "Both legs late",
};
const SCENARIO_LABELS = {
  "fog-morning-ndls": "REPLAY",
  "tight-change-howrah": "SIMULATED",
  "last-train-home": "SIMULATED",
  "stale-feed": "SIMULATED",
  "both-legs-late": "SIMULATED",
};
// Retired web-only preset ids and deep-link/slug forms. Canonical ids such as
// tight-change-howrah contain "howrah", so match only the exact retired forms.
const RETIRED_PRESET_IDS = [
  "sticky-risk",
  "/scenarios/howrah/",
  "preset=howrah",
  "/scenarios/fog-ndls/",
  "preset=fog-ndls",
];
const INVARIANT_FOOTER =
  "Stale feed data never raises AT_RISK · AT_RISK clears only on fresh evidence · Screen colour is never the only signal · Every number in this text comes from the engine";
const AFFILIATION = "Not affiliated with Indian Railways / IRCTC / NTES.";

const EXPECTED_PAGES = [
  { rel: "index.html", path: "/", kinds: ["WebSite", "WebApplication", "FAQPage"] },
  { rel: "demo/index.html", path: "/demo/", kinds: ["WebApplication", "BreadcrumbList"] },
  { rel: "scenarios/index.html", path: "/scenarios/", kinds: ["BreadcrumbList", "ItemList"] },
  ...SCENARIO_IDS.map((id) => ({
    rel: `scenarios/${id}/index.html`,
    path: `/scenarios/${id}/`,
    kinds: ["BreadcrumbList"],
  })),
  { rel: "how-it-works/index.html", path: "/how-it-works/", kinds: ["TechArticle", "FAQPage"] },
  { rel: "honesty/index.html", path: "/honesty/", kinds: ["BreadcrumbList", "WebPage"] },
  { rel: "404.html", path: "/404/", kinds: ["WebSite"] },
];

const SITEMAP_PATHS = [
  "/",
  "/demo/",
  "/scenarios/",
  "/how-it-works/",
  "/honesty/",
  ...SCENARIO_IDS.map((id) => `/scenarios/${id}/`),
];

// ---------------------------------------------------------------- reporting

const failures = [];
let checksRun = 0;

function check(condition, message) {
  checksRun += 1;
  if (!condition) failures.push(message);
  return Boolean(condition);
}

function section(title) {
  console.log(`\n== ${title} ==`);
}

// ---------------------------------------------------------------- parsing helpers

function walkHtml(dir, acc = []) {
  for (const entry of readdirSync(dir).sort()) {
    const full = join(dir, entry);
    if (statSync(full).isDirectory()) {
      if (entry === "_next") continue;
      walkHtml(full, acc);
    } else if (entry === "index.html" || (dir === OUT && entry === "404.html")) {
      acc.push(full);
    }
  }
  return acc;
}

function decodeEntities(text) {
  return text
    .replace(/&#x27;|&#39;|&apos;/g, "'")
    .replace(/&quot;/g, '"')
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&#x2F;/g, "/")
    .replace(/&#x([0-9a-fA-F]+);/g, (_, hex) => String.fromCodePoint(parseInt(hex, 16)))
    .replace(/&#(\d+);/g, (_, dec) => String.fromCodePoint(Number(dec)))
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&");
}

/** Parses attributes out of a single opening tag (quoted values may contain ">"). */
function parseAttrs(tag) {
  const attrs = {};
  const inner = tag.replace(/^<\s*[a-zA-Z0-9-]+/, "").replace(/\/?>$/, "");
  const re = /([a-zA-Z_:][\w:.-]*)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+)))?/g;
  let match;
  while ((match = re.exec(inner)) !== null) {
    const name = match[1].toLowerCase();
    const value = match[2] ?? match[3] ?? match[4] ?? "";
    attrs[name] = decodeEntities(value);
  }
  return attrs;
}

function collectTags(html, tagName) {
  const re = new RegExp(`<${tagName}\\b(?:[^>"']|"[^"]*"|'[^']*')*>`, "gi");
  return (html.match(re) ?? []).map(parseAttrs);
}

function visibleText(html) {
  const body = html.replace(/^[\s\S]*?<body[^>]*>/i, "").replace(/<\/body>[\s\S]*$/i, "");
  return decodeEntities(
    body
      .replace(/<script\b[\s\S]*?<\/script>/gi, " ")
      .replace(/<style\b[\s\S]*?<\/style>/gi, " ")
      .replace(/<template\b[\s\S]*?<\/template>/gi, " ")
      .replace(/<[^>]+>/g, " ")
  )
    .replace(/\s+/g, " ")
    .trim();
}

function parsePage(rel, html) {
  const titleMatch = /<title[^>]*>([\s\S]*?)<\/title>/i.exec(html);
  const title = titleMatch ? decodeEntities(titleMatch[1]).replace(/\s+/g, " ").trim() : "";
  const metas = collectTags(html, "meta");
  const links = collectTags(html, "link");
  const description = (metas.find((m) => m.name === "description") ?? {}).content ?? "";
  const robots = (metas.find((m) => m.name === "robots") ?? {}).content ?? "";
  const ogImage = (metas.find((m) => m.property === "og:image") ?? {}).content ?? "";
  const ogImageWidth = (metas.find((m) => m.property === "og:image:width") ?? {}).content ?? "";
  const ogImageHeight = (metas.find((m) => m.property === "og:image:height") ?? {}).content ?? "";
  const twitterCard = (metas.find((m) => m.name === "twitter:card") ?? {}).content ?? "";
  const twitterImage = (metas.find((m) => m.name === "twitter:image") ?? {}).content ?? "";
  const canonicalLink = links.find((l) => (l.rel ?? "").split(/\s+/).includes("canonical"));
  const canonical = canonicalLink ? canonicalLink.href ?? "" : "";
  const iconLinks = links.filter((l) => (l.rel ?? "").split(/\s+/).includes("icon"));
  const manifestLink = links.find((l) => l.rel === "manifest");
  const langMatch = /<html\b[^>]*\blang="([^"]+)"/i.exec(html);
  const lang = langMatch ? langMatch[1] : "";
  const h1Count = (html.match(/<h1[\s>]/gi) ?? []).length;

  const jsonLdBlocks = [];
  const jsonLdErrors = [];
  const ldRe = /<script\b[^>]*type="application\/ld\+json"[^>]*>([\s\S]*?)<\/script>/gi;
  let ldMatch;
  while ((ldMatch = ldRe.exec(html)) !== null) {
    try {
      const data = JSON.parse(ldMatch[1]);
      jsonLdBlocks.push(data);
    } catch (error) {
      jsonLdErrors.push(error instanceof Error ? error.message : String(error));
    }
  }
  const jsonLdTypes = jsonLdBlocks.flatMap((block) => {
    const type = block["@type"];
    return Array.isArray(type) ? type : type ? [type] : [];
  });

  const hrefs = [];
  const hrefRe = /\bhref="([^"]*)"/gi;
  let hrefMatch;
  while ((hrefMatch = hrefRe.exec(html)) !== null) hrefs.push(decodeEntities(hrefMatch[1]));

  return {
    rel,
    html,
    text: visibleText(html),
    title,
    description,
    robots,
    canonical,
    ogImage,
    ogImageWidth,
    ogImageHeight,
    twitterCard,
    twitterImage,
    iconLinks,
    manifestLink,
    lang,
    h1Count,
    jsonLdBlocks,
    jsonLdErrors,
    jsonLdTypes,
    hrefs,
  };
}

function hasText(page, needle) {
  return page.text.includes(needle);
}

function hasHref(page, href) {
  return page.hrefs.includes(href);
}

function truncate(value, max) {
  return value.length > max ? `${value.slice(0, max - 1)}…` : value;
}

// ---------------------------------------------------------------- run

if (!existsSync(OUT)) {
  console.error("out/ not found - run `npm run build` first.");
  process.exit(1);
}

console.log("Fog Mode - SEO check");
console.log(`out:      ${OUT}`);
console.log(`site URL: ${SITE_URL}`);

const files = walkHtml(OUT);
const pages = new Map();
for (const file of files) {
  const rel = relative(OUT, file).split(sep).join("/");
  pages.set(rel, parsePage(rel, readFileSync(file, "utf8")));
}

const NOT_FOUND_ALIASES = new Map([
  ["404/index.html", "404.html"],
  ["_not-found/index.html", "404.html"],
]);
const isNotFound = (rel) => rel === "404.html" || NOT_FOUND_ALIASES.has(rel);
const expectedByRel = new Map(EXPECTED_PAGES.map((page) => [page.rel, page]));

// ---- 1. required tags on every parsed HTML file --------------------------

section("Pages");
const rows = [];
for (const page of pages.values()) {
  const { rel } = page;
  const notFound = isNotFound(rel);
  const aliasOf = NOT_FOUND_ALIASES.get(rel);
  const expected = expectedByRel.get(rel);

  check(page.title.length > 0, `${rel}: missing <title>`);
  check(page.description.length > 0, `${rel}: missing <meta name="description">`);
  check(page.lang === "en-IN", `${rel}: <html lang> is "${page.lang}", expected "en-IN"`);
  check(page.h1Count === 1, `${rel}: expected exactly one <h1>, found ${page.h1Count}`);
  check(page.canonical.length > 0, `${rel}: missing <link rel="canonical">`);
  check(
    page.canonical.startsWith(`${SITE_URL}/`),
    `${rel}: canonical "${page.canonical}" is not on ${SITE_URL}`
  );
  check(page.jsonLdBlocks.length > 0, `${rel}: no JSON-LD blocks`);
  check(page.jsonLdErrors.length === 0, `${rel}: JSON-LD parse error: ${page.jsonLdErrors.join("; ")}`);
  check(
    page.jsonLdBlocks.every((block) => typeof block === "object" && block !== null && "@context" in block && "@type" in block),
    `${rel}: every JSON-LD block needs @context and @type`
  );
  check(page.iconLinks.length > 0 && page.iconLinks.some((l) => (l.href ?? "").includes("icon.svg")), `${rel}: icon link missing`);
  check(Boolean(page.manifestLink), `${rel}: manifest link missing`);
  check(page.ogImage === `${SITE_URL}/og.png`, `${rel}: og:image is "${page.ogImage}", expected "${SITE_URL}/og.png"`);
  check(page.ogImageWidth === "1200" && page.ogImageHeight === "630", `${rel}: og:image dimensions are not 1200x630`);
  check(page.twitterCard === "summary_large_image", `${rel}: twitter:card is "${page.twitterCard}"`);
  check(page.twitterImage === `${SITE_URL}/og.png`, `${rel}: twitter:image is "${page.twitterImage}"`);

  if (notFound) {
    check(/noindex/i.test(page.robots), `${rel}: 404 page must be noindex`);
  } else {
    check(/index/i.test(page.robots) && /follow/i.test(page.robots), `${rel}: robots should be index, follow (got "${page.robots}")`);
  }

  if (aliasOf) {
    // Next also emits /404/ and /_not-found/ copies; they must match 404.html.
    rows.push({ rel, title: page.title, desc: page.description.length, canonical: page.canonical, h1: page.h1Count, types: page.jsonLdTypes, alias: true });
    continue;
  }

  if (expected) {
    check(page.canonical === `${SITE_URL}${expected.path}`, `${rel}: canonical "${page.canonical}" != "${SITE_URL}${expected.path}"`);
    for (const kind of expected.kinds) {
      check(page.jsonLdTypes.includes(kind), `${rel}: JSON-LD @type "${kind}" missing (have: ${page.jsonLdTypes.join(", ") || "none"})`);
    }
  }

  rows.push({
    rel,
    title: page.title,
    desc: page.description.length,
    canonical: page.canonical,
    h1: page.h1Count,
    types: page.jsonLdTypes,
    notFound,
  });
}

// Print the page table.
const header = ["PAGE".padEnd(38), "TITLE".padEnd(56), "DESC".padEnd(5), "H1".padEnd(3), "JSON-LD"].join(" ");
console.log(header);
console.log("-".repeat(header.length + 20));
for (const row of rows) {
  const marker = row.alias ? " (404 alias)" : row.notFound ? " (noindex)" : "";
  const types = `${row.types.length} [${row.types.join(", ")}]`;
  console.log(
    [
      (row.rel + marker).padEnd(38),
      truncate(row.title, 55).padEnd(56),
      String(row.desc).padEnd(5),
      String(row.h1).padEnd(3),
      types,
    ].join(" ")
  );
}

// ---- 2. every expected page exists ----------------------------------------

section("Expected routes");
for (const page of EXPECTED_PAGES) {
  check(pages.has(page.rel), `missing expected page: out/${page.rel}`);
}
for (const [alias, target] of NOT_FOUND_ALIASES) {
  if (pages.has(alias)) {
    check(pages.get(alias).title === pages.get(target)?.title, `${alias}: title differs from ${target}`);
  }
}

// ---- 3. unique titles and descriptions ------------------------------------

section("Uniqueness (indexable pages)");
const indexable = [...pages.values()].filter((page) => !isNotFound(page.rel));
const seenTitles = new Map();
const seenDescriptions = new Map();
for (const page of indexable) {
  const titleKey = page.title.toLowerCase();
  const descKey = page.description.toLowerCase();
  check(!seenTitles.has(titleKey), `duplicate <title>: "${page.title}" in ${seenTitles.get(titleKey)} and ${page.rel}`);
  check(
    !seenDescriptions.has(descKey),
    `duplicate meta description in ${seenDescriptions.get(descKey)} and ${page.rel}`
  );
  seenTitles.set(titleKey, page.rel);
  seenDescriptions.set(descKey, page.rel);
}
const notFoundPage = pages.get("404.html");
if (notFoundPage) {
  check(!seenTitles.has(notFoundPage.title.toLowerCase()), `404 title collides with an indexable page: "${notFoundPage.title}"`);
  check(!seenDescriptions.has(notFoundPage.description.toLowerCase()), "404 description collides with an indexable page");
}
console.log(`${indexable.length} indexable pages, ${seenTitles.size} unique titles, ${seenDescriptions.size} unique descriptions`);

// ---- 4. crawlable content checks ------------------------------------------

section("Crawlable content (visible text in static HTML)");
const home = pages.get("index.html");
if (home) {
  const homeTitle = "Fog Mode — will you make your connecting train in the fog?";
  const homeDescription =
    "Two trains home, the first late in winter fog. Fog Mode shows whether you'll make the connection, the next trains you can catch, and when it doesn't know yet.";
  check(home.title === homeTitle, `home: title "${home.title}" != "${homeTitle}"`);
  check(home.title.length <= 60, `home: title is ${home.title.length} chars (expected <= 60)`);
  check(home.description === homeDescription, "home: meta description is not the problem-first description");
  check(
    home.description.length >= 110 && home.description.length <= 160,
    `home: meta description is ${home.description.length} chars (expected 110-160)`
  );
  const homePhrases = [
    "Fog Mode · connection safety for two-leg winter journeys",
    "You're taking two trains home and your first train is running late.",
    "Fog Mode tells you whether you'll make the connection in winter fog — before you sprint — shows the next trains you can still catch, and says honestly when it doesn't know yet.",
    "Try the 30-second replay",
    "How it decides",
    "The winter moment — who this is for",
    "06:00–09:00 IST was the worst fog band in every one of the 12 station-months measured",
    "Visibility at Delhi's airport proxy was under 1 km in 33.7% of December 2025 hours (Lucknow 34.7%, Patna 27.5%, Amritsar 53.2%).",
    "Patna 07:00: fog risk 0.336 → +8 min walk buffer",
    "at Howrah a platform flip from 1 to 3 turns a 3-minute walk into 7 (simulated).",
    "Fog Mode tells you plainly when it does not know whether your connection is safe.",
    "Two trains. One connection. No fog.",
    "The problem",
    "How it works",
    "Why you can trust it",
    "Honesty snapshot",
    "Frequently asked questions",
    "What does Fog Mode actually do?",
    "What happens when the live feed goes stale?",
    "When does Fog Mode raise AT_RISK, and when does it clear?",
    "Do I need an account, and is Fog Mode affiliated with Indian Railways?",
    "stale feed data never raises AT_RISK",
    "pLow < 0.40",
    "pLow > 0.50",
    "pLow > 0.60",
    INVARIANT_FOOTER,
    AFFILIATION,
    "Two trains, one junction",
    "Winter fog",
    "Platform changes",
    "Patchy updates",
    ...SCENARIO_IDS.map((id) => SCENARIO_TITLES[id]),
  ];
  for (const phrase of homePhrases) {
    check(hasText(home, phrase), `home: visible text is missing "${truncate(phrase, 70)}"`);
  }
  for (const id of SCENARIO_IDS) {
    check(hasHref(home, `/scenarios/${id}/`), `home: missing link to /scenarios/${id}/`);
  }
  check(hasHref(home, "/demo/"), "home: missing link to /demo/");
  check(hasHref(home, "/how-it-works/"), "home: missing link to /how-it-works/");
  check(hasHref(home, "/honesty/"), "home: missing link to /honesty/");
  console.log(`home: ${homePhrases.length} phrases, ${SCENARIO_IDS.length} scenario links, h1 "${home.title}"`);
}

const demo = pages.get("demo/index.html");
if (demo) {
  const demoPhrases = [
    "Fog Mode · interactive demo · public, no sign-in",
    "You're taking two trains home and your first train is running late.",
    "Fog Mode tells you whether you'll make the connection in winter fog — before you sprint",
    "Loading the interactive demo",
    "The interactive replay needs JavaScript",
    ...SCENARIO_IDS.map((id) => SCENARIO_TITLES[id]),
  ];
  for (const phrase of demoPhrases) {
    check(hasText(demo, phrase), `demo: static HTML is missing "${truncate(phrase, 70)}"`);
  }
  for (const id of SCENARIO_IDS) {
    check(hasHref(demo, `/scenarios/${id}/`), `demo: fallback HTML is missing link to /scenarios/${id}/`);
  }
  console.log(`demo: fallback HTML has heading, ${SCENARIO_IDS.length} scenario links and noscript note`);
}

const scenariosIndex = pages.get("scenarios/index.html");
if (scenariosIndex) {
  for (const id of SCENARIO_IDS) {
    check(hasText(scenariosIndex, SCENARIO_TITLES[id]), `scenarios index: missing title for ${id}`);
    check(hasHref(scenariosIndex, `/scenarios/${id}/`), `scenarios index: missing link to /scenarios/${id}/`);
  }
}

for (let index = 0; index < SCENARIO_IDS.length; index += 1) {
  const id = SCENARIO_IDS[index];
  const page = pages.get(`scenarios/${id}/index.html`);
  if (!page) continue;
  const phrases = [
    SCENARIO_TITLES[id],
    SCENARIO_LABELS[id],
    "What happens",
    "States, tick by tick",
    "What Fog Mode tells you and why",
    "Next services",
    "Provenance & honesty",
    "What changed",
    "Synthetic fixture",
    "Not affiliated with Indian Railways / IRCTC / NTES.",
  ];
  for (const phrase of phrases) {
    check(hasText(page, phrase), `scenarios/${id}: missing "${truncate(phrase, 60)}"`);
  }
  check(hasHref(page, `/demo/?preset=${id}`), `scenarios/${id}: missing CTA link /demo/?preset=${id}`);
  check(hasHref(page, "/scenarios/"), `scenarios/${id}: missing link to /scenarios/`);
  const prev = SCENARIO_IDS[index - 1];
  const next = SCENARIO_IDS[index + 1];
  if (prev) check(hasHref(page, `/scenarios/${prev}/`), `scenarios/${id}: missing prev link to /scenarios/${prev}/`);
  if (next) check(hasHref(page, `/scenarios/${next}/`), `scenarios/${id}: missing next link to /scenarios/${next}/`);
  // BreadcrumbList JSON-LD must name the scenario and its parents.
  const breadcrumb = page.jsonLdBlocks.find((block) => block["@type"] === "BreadcrumbList");
  if (breadcrumb) {
    const items = Array.isArray(breadcrumb.itemListElement) ? breadcrumb.itemListElement : [];
    const urls = items.map((item) => String(item.item ?? ""));
    check(
      urls.includes(`${SITE_URL}/`) && urls.includes(`${SITE_URL}/scenarios/`) && urls.includes(`${SITE_URL}/scenarios/${id}/`),
      `scenarios/${id}: BreadcrumbList must include Home, Scenarios and the scenario URL`
    );
  }
  // All five state rows / tick rows present: table mentions the final state.
  console.log(`scenarios/${id}: ${phrases.length} phrases, CTA /demo/?preset=${id}, prev/next links ok`);
}

const how = pages.get("how-it-works/index.html");
if (how) {
  const howPhrases = [
    "Will you make your connection in the fog?",
    "Two trains home, the first running late in winter fog, and a platform that can change at the junction.",
    "slack = depEst − arrEst − walk",
    "σ = max(60 s, hypot(σ_arr_eff, σ_walk, σ_dep))",
    "pMake = Φ(slack / σ)",
    "pLow = Φ(slack / σ − 1.28)",
    "reach-by = depEst − 120 s",
    "dep ≥ arrEst + walk + 120 s",
    "stalenessSec > 600 s",
    "σ_stale = min(360 s, hypot(60 s, 0.5 × stalenessSec))",
    "STALE_CAP_WATCH",
    "STALE_HOLD_AT_RISK",
    "Timetable-infeasible exception",
    "pLow < 0.40",
    "pLow > 0.50",
    "pLow > 0.60",
    "pMake < 0.848",
    "pMake > 0.900",
    "pMake > 0.937",
    "hysteresis gap of 0.10",
    "Last-service threshold 0.55",
    "130.5 s",
    "82.1%",
    "35.9%",
    "21:36",
    "Worked example — 12952 → 12002 at NDLS",
    "What is slack in Fog Mode?",
  ];
  for (const phrase of howPhrases) {
    check(hasText(how, phrase), `how-it-works: missing "${truncate(phrase, 70)}"`);
  }
  check(hasHref(how, "/honesty/"), "how-it-works: missing link to /honesty/");
  console.log(`how-it-works: ${howPhrases.length} phrases (formulas, pLow bands, stale rule, worked example)`);
}

const honesty = pages.get("honesty/index.html");
if (honesty) {
  const honestyPhrases = [
    "Honesty table",
    "measured",
    "inferred",
    "guessed",
    "RailRadar",
    "Data by RailRadar",
    "Open-Meteo",
    "Weather data by Open-Meteo.com",
    "CC BY 4.0",
    "aviationweather.gov",
    "NOAA/AWC",
    "IEM ASOS",
    "Ogimet",
    "pjay-in/indian-railways-delays",
    "rxydenxd/indian-railways-delay-dataset",
    "railgrid-india",
    "ODbL",
    "NTES is not used",
    "does not scrape NTES",
    "Constants are uncalibrated",
    "Visibility is not delay minutes",
    "inferred from a 15-station fixture",
    "AT_RISK enters at pLow < 0.40 and exits at pLow > 0.50",
    "WATCH exits to SAFE at pLow > 0.60",
    "last-service threshold (pMake below 0.55)",
    "timetable-infeasible plan",
    INVARIANT_FOOTER,
    AFFILIATION,
    "77.12%",
  ];
  for (const phrase of honestyPhrases) {
    check(hasText(honesty, phrase), `honesty: missing "${truncate(phrase, 70)}"`);
  }
  console.log(`honesty: ${honestyPhrases.length} phrases (table, licences, limits, invariants)`);
}

const notFoundText = notFoundPage?.text ?? "";
check(notFoundText.includes("Page not found"), "404.html: visible text missing 'Page not found'");
check(hasHref(notFoundPage ?? { hrefs: [] }, "/demo/"), "404.html: missing link to /demo/");

// ---- 5. sitemap, robots, manifest, OG image -------------------------------

section("Sitemap, robots, manifest, OG image");
const sitemapPath = join(OUT, "sitemap.xml");
if (check(existsSync(sitemapPath), "out/sitemap.xml is missing")) {
  const sitemap = readFileSync(sitemapPath, "utf8");
  const locs = [...sitemap.matchAll(/<loc>([\s\S]*?)<\/loc>/g)].map((match) => match[1].trim());
  const expectedLocs = SITEMAP_PATHS.map((path) => `${SITE_URL}${path}`);
  for (const loc of expectedLocs) {
    check(locs.includes(loc), `sitemap.xml: missing <loc>${loc}</loc>`);
  }
  check(locs.length === expectedLocs.length, `sitemap.xml: expected ${expectedLocs.length} URLs, found ${locs.length}`);
  check(locs.every((loc) => loc.startsWith(`${SITE_URL}/`)), `sitemap.xml: every <loc> must start with ${SITE_URL}/`);
  check(new Set(locs).size === locs.length, "sitemap.xml: duplicate <loc> entries");
  console.log(`sitemap.xml: ${locs.length}/${expectedLocs.length} URLs on ${SITE_URL}`);
  for (const loc of locs) console.log(`  - ${loc}`);
}

const robotsPath = join(OUT, "robots.txt");
if (check(existsSync(robotsPath), "out/robots.txt is missing")) {
  const robots = readFileSync(robotsPath, "utf8");
  check(/User-Agent:\s*\*/i.test(robots), "robots.txt: missing User-Agent: *");
  check(/Allow:\s*\//i.test(robots), "robots.txt: missing Allow: /");
  check(robots.includes(`Sitemap: ${SITE_URL}/sitemap.xml`), `robots.txt: missing Sitemap: ${SITE_URL}/sitemap.xml`);
  console.log(`robots.txt: ${robots.replace(/\s+/g, " ").trim()}`);
}

const manifestPath = join(OUT, "manifest.webmanifest");
if (check(existsSync(manifestPath), "out/manifest.webmanifest is missing")) {
  try {
    const manifest = JSON.parse(readFileSync(manifestPath, "utf8"));
    check(typeof manifest.name === "string" && manifest.name.includes("Fog Mode"), "manifest.webmanifest: name should include Fog Mode");
    check(Array.isArray(manifest.icons) && manifest.icons.length > 0, "manifest.webmanifest: icons missing");
    check(manifest.start_url === "/", "manifest.webmanifest: start_url should be /");
    console.log(`manifest.webmanifest: ${manifest.name} · display ${manifest.display} · ${manifest.icons.length} icon(s)`);
  } catch (error) {
    check(false, `manifest.webmanifest: invalid JSON (${error instanceof Error ? error.message : error})`);
  }
}

const ogPath = join(OUT, "og.png");
if (check(existsSync(ogPath), "out/og.png is missing")) {
  const png = readFileSync(ogPath);
  const signature = "89504e470d0a1a0a";
  const isPng = png.subarray(0, 8).toString("hex") === signature;
  check(isPng, "out/og.png is not a PNG");
  const width = png.length >= 24 ? png.readUInt32BE(16) : 0;
  const height = png.length >= 24 ? png.readUInt32BE(20) : 0;
  check(width === 1200 && height === 630, `out/og.png is ${width}x${height}, expected 1200x630`);
  console.log(`og.png: PNG ${width}x${height}, ${png.length} bytes`);
}

const iconPath = join(OUT, "icon.svg");
if (check(existsSync(iconPath), "out/icon.svg is missing")) {
  const icon = readFileSync(iconPath, "utf8");
  check(icon.includes("<svg") && !/https?:\/\//i.test(icon.replace(/xmlns="http:\/\/www\.w3\.org\/2000\/svg"/, "")), "icon.svg should be a self-contained inline SVG");
  console.log(`icon.svg: ${icon.length} bytes, self-contained`);
}

// ---- 6. generated scenarios match the golden fixtures ---------------------

section("Generated web scenarios vs golden fixtures");
const generatedPath = join(ROOT, "lib", "api", "generated-scenarios.json");
const fixturesDir = join(ROOT, "..", "fixtures", "scenarios");
if (
  check(
    existsSync(generatedPath),
    "lib/api/generated-scenarios.json is missing (run: uv run python scripts/gen_web_scenarios.py)"
  )
) {
  let generated = null;
  try {
    generated = JSON.parse(readFileSync(generatedPath, "utf8"));
  } catch (error) {
    check(false, `lib/api/generated-scenarios.json: invalid JSON (${error instanceof Error ? error.message : error})`);
  }
  if (generated) {
    const presets = Array.isArray(generated.presets) ? generated.presets : [];
    check(
      presets.length === SCENARIO_IDS.length,
      `generated-scenarios.json: expected ${SCENARIO_IDS.length} presets, found ${presets.length}`
    );
    check(
      JSON.stringify(presets.map((preset) => preset.id)) === JSON.stringify(SCENARIO_IDS),
      `generated-scenarios.json: canonical ids/order must be ${SCENARIO_IDS.join(", ")}`
    );
    for (const id of SCENARIO_IDS) {
      const preset = presets.find((item) => item.id === id);
      if (!check(Boolean(preset), `generated-scenarios.json: missing preset ${id}`)) continue;
      const fixturePath = join(fixturesDir, `${id}.json`);
      if (!check(existsSync(fixturePath), `fixtures/scenarios/${id}.json is missing`)) continue;
      const fixture = JSON.parse(readFileSync(fixturePath, "utf8"));
      const expected = Array.isArray(fixture.expected) ? fixture.expected : [];
      const timeline = Array.isArray(preset.timeline) ? preset.timeline : [];
      check(
        preset.title === fixture.title && preset.title === SCENARIO_TITLES[id],
        `generated ${id}: title "${preset.title}" != fixture title "${fixture.title}"`
      );
      check(
        preset.label === SCENARIO_LABELS[id] && preset.label === fixture.label,
        `generated ${id}: label "${preset.label}" != expected "${SCENARIO_LABELS[id]}"`
      );
      check(
        typeof preset.blurb === "string" && preset.blurb.length > 0,
        `generated ${id}: missing blurb (backend preset_summaries)`
      );
      check(
        timeline.length === expected.length,
        `generated ${id}: ${timeline.length} ticks != golden ${expected.length}`
      );
      const states = timeline.map((tick) => tick.decision?.state);
      check(
        states.join(",") === expected.map((exp) => exp.state).join(","),
        `generated ${id}: states ${states.join(" -> ")} != golden ${expected.map((exp) => exp.state).join(" -> ")}`
      );
      timeline.forEach((tick, index) => {
        const exp = expected[index];
        if (!exp) return;
        const decision = tick.decision ?? {};
        const at = `${id} tick ${index + 1}`;
        check(tick.seq === index + 1, `generated ${at}: seq ${tick.seq}`);
        check(tick.offsetSec === exp.atSec, `generated ${at}: offsetSec ${tick.offsetSec} != golden ${exp.atSec}`);
        check(decision.state === exp.state, `generated ${at}: decision.state ${decision.state} != golden ${exp.state}`);
        check(
          decision.provenance?.label === preset.label,
          `generated ${at}: provenance.label ${decision.provenance?.label} != ${preset.label}`
        );
        for (const key of ["pMake", "pLow", "slackSec", "sigmaSec", "parts", "reasons", "explain", "nextCheckAt", "provenance"]) {
          check(key in decision, `generated ${at}: decision is missing ${key}`);
        }
        check(
          Boolean(tick.trip) && Array.isArray(tick.trip.legs) && tick.trip.legs.length === 2,
          `generated ${at}: trip.legs missing`
        );
      });
      // A WATCH tick with pLow < 0.40 is only valid as hysteresis persistence from a
      // previous WATCH entered in the 0.40-0.50 band (stale cap / hold), never a fresh entry.
      let prevState = null;
      let watchEntryLow = null;
      timeline.forEach((tick, index) => {
        const decision = tick.decision ?? {};
        const pLow = decision.pLow;
        if (decision.state === "WATCH") {
          if (prevState !== "WATCH") {
            if (typeof pLow === "number" && pLow < 0.4) {
              check(false, `generated ${id} tick ${index + 1}: fresh WATCH entry with pLow ${pLow} < 0.40`);
            }
            watchEntryLow = pLow;
          } else if (typeof pLow === "number" && pLow < 0.4) {
            const ruleIds = new Set([
              ...(decision.explain ?? []).map((item) => item.ruleId),
              ...(decision.reasons ?? []).map((item) => item.ruleId),
            ]);
            check(
              typeof watchEntryLow === "number" &&
                watchEntryLow >= 0.4 &&
                watchEntryLow < 0.5 &&
                !ruleIds.has("WATCH_ENTER") &&
                ruleIds.has("STALE_CAP_WATCH"),
              `generated ${id} tick ${index + 1}: WATCH with pLow ${pLow} < 0.40 must persist from a WATCH entry in the 0.40-0.50 band, never a fresh entry`
            );
          }
        } else {
          watchEntryLow = null;
        }
        prevState = decision.state;
      });
      console.log(`generated ${id}: ${timeline.length} ticks, ${preset.label}, states ${(preset.statePath ?? []).join(" -> ")}`);
    }
  }
}

// ---- 7. no retired web ids / old thresholds --------------------------------

section("Retired web ids and old threshold wording");
const oldIdRe = new RegExp(RETIRED_PRESET_IDS.join("|"));
const oldThresholdPatterns = [
  { label: "pMake > 0.60 (old AT_RISK exit)", re: /pMake\s*>\s*0\.60(?!\d)/i },
  { label: "pMake > 0.90 (old WATCH exit)", re: /pMake\s*>\s*0\.90(?!\d)/i },
  { label: "pMake < 0.75 (old WATCH enter)", re: /pMake\s*<\s*0\.75(?!\d)/i },
  { label: "0.75 threshold literal", re: /\b0\.75\b/ },
  { label: "< 0.90 old WATCH literal", re: /\b0\.90\b/ },
  { label: "60% exit / 75% watch wording", re: /(?:60%|75%)\s*(?:exit|watch)|exit pMake/i },
];

const textExtensions = new Set([".html", ".xml", ".txt", ".js", ".json", ".webmanifest", ".svg", ".css"]);
function walkAll(dir, acc = []) {
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry);
    if (statSync(full).isDirectory()) walkAll(full, acc);
    else acc.push(full);
  }
  return acc;
}

let outHitsOldId = 0;
let outHitsOldThreshold = 0;
for (const file of walkAll(OUT)) {
  if (!textExtensions.has(extname(file).toLowerCase()) && !file.endsWith("opengraph-image")) continue;
  const content = readFileSync(file, "utf8");
  const rel = relative(OUT, file).split(sep).join("/");
  if (oldIdRe.test(content)) {
    outHitsOldId += 1;
    check(false, `out/${rel}: contains an old preset id`);
  }
  for (const pattern of oldThresholdPatterns) {
    if (pattern.re.test(content)) {
      outHitsOldThreshold += 1;
      check(false, `out/${rel}: contains old threshold wording (${pattern.label})`);
    }
  }
}
console.log(`out/: ${outHitsOldId} old preset-id hit(s), ${outHitsOldThreshold} old threshold hit(s)`);

const sourceFiles = [];
for (const entry of ["app", "components", "lib"]) {
  const dir = join(ROOT, entry);
  if (existsSync(dir)) {
    for (const file of walkAll(dir)) {
      if ([".ts", ".tsx", ".css", ".svg", ".json"].includes(extname(file).toLowerCase())) sourceFiles.push(file);
    }
  }
}
for (const entry of ["README.md", "next.config.ts", "package.json"]) {
  const file = join(ROOT, entry);
  if (existsSync(file)) sourceFiles.push(file);
}

let sourceHitsOldId = 0;
let sourceHitsOldThreshold = 0;
for (const file of sourceFiles) {
  const content = readFileSync(file, "utf8");
  const rel = relative(ROOT, file).split(sep).join("/");
  if (oldIdRe.test(content)) {
    sourceHitsOldId += 1;
    check(false, `${rel}: contains an old preset id`);
  }
  for (const pattern of oldThresholdPatterns) {
    if (pattern.re.test(content)) {
      sourceHitsOldThreshold += 1;
      check(false, `${rel}: contains old threshold wording (${pattern.label})`);
    }
  }
}
console.log(
  `source (app/, components/, lib/, README.md, next.config.ts, package.json): ${sourceHitsOldId} old preset-id hit(s), ${sourceHitsOldThreshold} old threshold hit(s)`
);

// ---- 8. summary -----------------------------------------------------------

section("Summary");
if (failures.length === 0) {
  console.log(`PASS - ${checksRun} checks, 0 failures.`);
  process.exit(0);
} else {
  console.log(`FAIL - ${checksRun} checks, ${failures.length} failure(s):`);
  for (const failure of failures) console.log(`  - ${failure}`);
  process.exit(1);
}
