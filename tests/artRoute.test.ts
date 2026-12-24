import assert from "node:assert/strict";
import test from "node:test";
import { JSDOM } from "jsdom";
import { normalizeSettings } from "../src/settings";
import {
  ART_ROUTE_HANDOFF,
  SHARED_HERO,
  artRouteCss,
  markArtworkHandoff,
  sharedHeroCss,
} from "../src/theme/artRoute";
import { VERIFIED_STAMPS } from "../src/theme/currentBuild";
import { resolveRoles } from "../src/theme/discovery";
import { nativeCss } from "../src/theme/styles";

const settings = normalizeSettings({});
const home =
  '<div class="TDMpZDgcBTU- BigArtMode"><div id="hero" class="Ii-H-52Dzjw-"><img></div></div>';
const detail = '<div class="FxbXgQP6ze4-"><div class="shMQ9aPAAXY-">Details</div></div>';
const base = "_68t1BxZvEks- P6bKJOwuOC8-";
const enterStart = "U1JUjZkD9Ts-";
const enterEnd = "_2ifZX3rLnUA-";
const exitStart = "BS2rS1FpgMA-";
const exitEnd = "lEpDlLmz-kg-";

test("art route handoff is authorized only by an actual Home/details route pair", () => {
  const doc = new JSDOM("").window.document;
  const attr = () => doc.documentElement.getAttribute(ART_ROUTE_HANDOFF);
  markArtworkHandoff(doc, undefined, "/library/home");
  assert.equal(attr(), null);
  for (const game of ["/library/app/123", "/library/collection/favorites/123"]) {
    markArtworkHandoff(doc, "/library/home", game);
    assert.equal(attr(), "game-detail");
    markArtworkHandoff(doc, game, "/library/home");
    assert.equal(attr(), "home");
    markArtworkHandoff(doc, "/library/home", "/settings/home");
    assert.equal(attr(), null);
  }
  for (const path of ["/search", "/library", "/library/app/123/achievements", "/unknown"]) {
    markArtworkHandoff(doc, "/library/home", path);
    assert.equal(attr(), null);
    markArtworkHandoff(doc, path, "/library/home");
    assert.equal(attr(), null);
  }
});

test("only the verified main route wrappers stay full-size and opaque during artwork route handoffs", () => {
  for (const stamp of VERIFIED_STAMPS) {
    const roles = resolveRoles({}, stamp);
    const css = artRouteCss(settings, roles);
    assert.ok(nativeCss(settings, roles).includes(css));
    const rules = [...css.matchAll(/([^{}]+)\{([^{}]+)\}/g)].map(([, s, body]) => ({
      selector: s!.trim(),
      body: body!,
    }));
    assert.equal(rules.length, 8);
    // The opacity delta on exit is deliberate: Steam depends on receiving the
    // real transitionend event. Do not globally disable its transitions.
    assert.doesNotMatch(css, /transition:|animation:|display:none|pointer-events/);
    for (const [target, from, to] of [
      ["game-detail", home, detail],
      ["home", detail, home],
    ]) {
      const doc =
        new JSDOM(`<html data-frosted-fluorite data-ff-window="main" ${ART_ROUTE_HANDOFF}="${target}"><body>
        <div class="XvTLhrckAk4-">
          <div class="xHfPnCn4bHY-">
            <div id="old" class="${base} ${exitStart}"><div class="Bt6tF26yIFw-">${from}</div></div>
            <div id="new" class="${base} ${enterStart}"><div class="Bt6tF26yIFw-"></div></div>
            <div id="other" class="${base} ${enterStart}"><div class="_19TfI4I6l-k-">Search</div></div>
          </div>
        </div>
        <div id="outside" class="${base} ${exitEnd}">${from}</div>
      </body></html>`).window.document;
      const elements = (id: string) =>
        rules.filter((r) => doc.getElementById(id)!.matches(r.selector)).map((r) => r.body);
      assert.deepEqual(elements("old"), ["transform:scale(1)!important;opacity:1!important;"]);
      assert.deepEqual(elements("new"), []);
      doc.getElementById("old")!.className = `${base} ${exitEnd}`;
      assert.deepEqual(elements("old"), ["transform:scale(1)!important;opacity:.99!important;"]);
      doc.getElementById("new")!.firstElementChild!.innerHTML = to;
      for (const phase of [enterStart, enterEnd]) {
        doc.getElementById("new")!.className = `${base} ${phase}`;
        assert.deepEqual(elements("new"), ["transform:scale(1)!important;opacity:1!important;"]);
        assert.ok(elements("old").includes("visibility:hidden!important;"));
        for (const id of ["other", "outside", "hero"]) {
          const node = doc.getElementById(id);
          if (node) assert.ok(!rules.some((r) => node.matches(r.selector)), id);
        }
      }
      doc.documentElement.removeAttribute(ART_ROUTE_HANDOFF);
      assert.deepEqual(elements("old"), []);
      assert.deepEqual(elements("new"), []);
      doc.documentElement.setAttribute(ART_ROUTE_HANDOFF, target!);
      doc.documentElement.setAttribute("data-ff-window", "overlay");
      assert.deepEqual(elements("old"), []);
      assert.deepEqual(elements("new"), []);
    }
  }
  for (const value of [{ home: false }, { gameDetails: false }])
    assert.equal(artRouteCss(normalizeSettings(value), resolveRoles({}, VERIFIED_STAMPS[0])), "");
  assert.equal(artRouteCss(settings, resolveRoles({}, "unknown")), "");
});

test("static hero paint uses only verified native images, leaving controls, logos and media unchanged", () => {
  for (const stamp of VERIFIED_STAMPS) {
    const roles = resolveRoles({}, stamp);
    const css = sharedHeroCss(settings, roles);
    assert.ok(nativeCss(settings, roles).includes(css));
    assert.doesNotMatch(css, /animation(?:-name|-duration)?:|display:none|transition:none/);
    const rules = [...css.matchAll(/([^{}]+)\{([^{}]+)\}/g)].map(([, selector, body]) => ({
      selector: selector!.trim(),
      body: body!,
    }));
    const d = new JSDOM(`<html data-frosted-fluorite data-ff-window="main" ${SHARED_HERO}><body>
      <div class="TDMpZDgcBTU- BigArtMode"><div id="homehero" class="Ii-H-52Dzjw-">
        <img id="current" class="_--wf8MurgEk-"><img id="outgoing" class="_--wf8MurgEk- NXfsmc--N-U-"><img id="unrelated">
      </div><img id="card" class="_--wf8MurgEk-"></div>
      <div id="inner" class="aqfOaplliDM-"><div id="header" class="tBc3IiNaaho-"><div id="capsule" class="i9KcRmbfbvg-">
        <div class="rzNYjeGJ-u8-"><div class="_1SO3fzpXZMg-">
          <img id="primary" class="oAbYPcN6xMk-">
          <img id="reflected" class="oAbYPcN6xMk- ArI6ZTmOyrU-">
          <img id="blurred" class="oAbYPcN6xMk- EqH7klwhYE0-">
          <video id="video" class="trailerhero-video"></video><img id="trailerlogo" class="oAbYPcN6xMk- trailerhero-logo">
        </div></div><img id="logo" class="hNHwGI-JZlg-">
      </div></div><div class="tDK2Pg6-zpk-"><button id="dock">Play</button></div></div>
    </body></html>`).window.document;
    const match = (id: string) =>
      rules
        .filter((r) => d.getElementById(id)!.matches(r.selector))
        .map((r) => r.body)
        .join(" ");
    assert.match(match("current"), /transform:none!important/);
    assert.match(match("current"), /opacity:1!important/);
    assert.match(match("outgoing"), /opacity:0!important/);
    assert.match(match("primary"), /content:var\(--ff-shared-hero-source\)!important/);
    assert.match(match("primary"), /height:var\(--ff-shared-hero-height\)!important/);
    assert.match(match("primary"), /clip-path:inset/);
    assert.match(match("header"), /opacity:1!important/);
    const fallback = rules.find(
      (rule) => rule.selector.endsWith("::before") && rule.selector.includes("i9KcRmbfbvg-"),
    )!;
    assert.ok(fallback);
    assert.match(
      fallback.body,
      /background:var\(--ff-shared-hero-source\) center\/cover no-repeat/,
    );
    const fallbackTarget = fallback.selector.replace(/::before$/, "");
    assert.ok(
      !d.getElementById("capsule")!.matches(fallbackTarget),
      "Native photo already mounted",
    );
    const primary = d.getElementById("primary")!;
    const parent = primary.parentElement!;
    primary.remove();
    assert.ok(
      d.getElementById("capsule")!.matches(fallbackTarget),
      "Retain carried art until native image mounts",
    );
    parent.prepend(primary);
    const homeFallback = rules.find(
      (rule) => rule.selector.endsWith("::before") && rule.selector.includes("Ii-H-52Dzjw-"),
    )!;
    assert.ok(homeFallback);
    const homeFallbackTarget = homeFallback.selector.replace(/::before$/, "");
    d.documentElement.setAttribute(ART_ROUTE_HANDOFF, "home");
    assert.ok(!d.getElementById("homehero")!.matches(homeFallbackTarget));
    const current = d.getElementById("current")!;
    const hero = current.parentElement!;
    current.remove();
    assert.ok(hero.matches(homeFallbackTarget), "Preserve carried image while Home remounts");
    hero.prepend(current);
    d.documentElement.removeAttribute(ART_ROUTE_HANDOFF);
    for (const id of [
      "card",
      "unrelated",
      "reflected",
      "blurred",
      "video",
      "trailerlogo",
      "logo",
      "dock",
      "inner",
    ])
      assert.equal(match(id), "", id);
    d.documentElement.removeAttribute(SHARED_HERO);
    assert.equal(match("header"), "");
    assert.doesNotMatch(match("primary"), /content:var/);
    assert.match(match("primary"), /height:var\(--ff-shared-hero-height\)/);
    d.documentElement.setAttribute(SHARED_HERO, "");
    const launch = d.createElement("div");
    launch.className = "TMbLxXO0hoY-";
    d.getElementById("inner")!.append(launch);
    assert.equal(match("primary"), "", "Cinematic launch retains its own native art");
    assert.equal(match("header"), "");
  }
  assert.equal(sharedHeroCss(settings, resolveRoles({}, "unknown")), "");
  assert.equal(
    sharedHeroCss(normalizeSettings({ home: false }), resolveRoles({}, VERIFIED_STAMPS[0])),
    "",
  );
  for (const patch of [{ gameDetails: false }, { cleanDetails: false }])
    assert.doesNotMatch(
      sharedHeroCss(normalizeSettings(patch), resolveRoles({}, VERIFIED_STAMPS[0])),
      /--ff-shared-hero-source/,
    );
  assert.match(
    sharedHeroCss(normalizeSettings({ feed: "hidden" }), resolveRoles({}, VERIFIED_STAMPS[0])),
    /calc\(100vh - var\(--basicui-footer-height,40px\)\)/,
  );
});
