import assert from "node:assert/strict";
import test from "node:test";
import { JSDOM } from "jsdom";
import { resolveRoles, findRole, detectFeedSections, roleSelector } from "../src/theme/discovery";
import { nativeCss, tokensCss, ThemeCssCache } from "../src/theme/styles";
import { normalizeSettings } from "../src/settings";

test("runtime map follows a changed opaque class value", () => {
  const doc = new JSDOM('<div class="renamed-2026-play">Play</div>').window.document;
  let roles = resolveRoles({
    classMap: [{ PlayButtonContainer: "a9", PlayButton: "renamed-2026-play" }],
  });
  assert.equal(findRole(doc, roles, "play").length, 1);
  doc.querySelector("div")!.className = "totally-new";
  roles = resolveRoles({ classMap: [{ PlayButtonContainer: "b7", PlayButton: "totally-new" }] });
  assert.equal(findRole(doc, roles, "play").length, 1);
});

test("current readable classes and older suffixed classes both resolve", () => {
  const doc = new JSDOM(`
    <div class="something header_Header more"></div>
    <div class="gamepadhomerecentgames_RecentGamesInnerContainer"></div>
    <div class="applaunchingdetails_Container"></div>
    <div class="quickaccessmenu_QuickAccessMenu_xxxxx"></div>
    <div class="gamepadpagedsettings_PagedSettingsDialog"></div>
    <div class="gamepadtoasts_GamepadToastPopup"></div>
  `).window.document;
  const roles = resolveRoles({});
  for (const role of ["header", "recent", "launch", "qam", "settingsRoot", "toastHost"] as const) {
    assert.equal(findRole(doc, roles, role).length, 1, role);
  }
});

test("generic names do not style unrelated modules", () => {
  const doc = new JSDOM('<div class="unrelated">Do not style</div>').window.document;
  const roles = resolveRoles({ classMap: [{ Container: "unrelated", Button: "other" }] });
  assert.equal(findRole(doc, roles, "detailRoot").length, 0);
  assert.equal(findRole(doc, roles, "launch").length, 0);
});

test("feed discovery uses identifiable sections only", () => {
  const doc = new JSDOM(
    '<section class="gamepadhome_FriendsOnline"></section><section class="gamepadhome_WhatsNew"></section>',
  ).window.document;
  const sections = detectFeedSections(doc, resolveRoles({}));
  assert.equal(sections.friends.length, 1);
  assert.equal(sections.news.length, 1);
  assert.equal(sections.recommended.length, 0);
});

test("settings generate bounded scoped CSS and disable sections", () => {
  const roles = resolveRoles({
    quickAccessMenuClasses: { QuickAccessMenu: "new-qam", TabGroupPanel: "new-tab" },
  });
  const css = nativeCss(normalizeSettings({ qam: true }), roles);
  assert.match(css, /html\[data-frosted-fluorite\]/);
  assert.match(css, /new-qam/);
  assert.doesNotMatch(nativeCss(normalizeSettings({ qam: false }), roles), /new-qam/);
  assert.match(tokensCss(normalizeSettings({ reducedEffects: true })), /--ff-blur: 0px/);
  assert.match(tokensCss(normalizeSettings({ reducedEffects: true })), /--ff-transition: 0ms/);
});

test("native Home feed modes and independent cover effects", () => {
  const css = (value: object) =>
    nativeCss(normalizeSettings(value), resolveRoles({}, "11347972"), "logo.svg");
  assert.doesNotMatch(css({}), /tnXUD5b4-eI-.*margin-top:0!important/);
  assert.match(css({}), /padding-bottom:24px!important/);
  assert.match(css({}), /bottom:48px/);
  assert.equal(css({ feed: "inline" }), css({ feed: "page" }));
  assert.doesNotMatch(css({ feed: "hidden" }), /ffCaret/);
  assert.doesNotMatch(css({ reducedEffects: true }), /ffCaret/);
  assert.match(css({ feed: "hidden" }), /tnXUD5b4-eI-.*display:none/);
  assert.match(css({}), /ffSweep/);
  assert.doesNotMatch(css({ shine: false }), /ffSweep/);
  assert.doesNotMatch(css({ reducedEffects: true }), /ffSweep/);
  assert.doesNotMatch(css({ reflection: false }), /145deg,#fff1/);
  assert.doesNotMatch(css({ branding: false }), /logo.svg/);
  assert.match(css({}), /logo.svg/);
});

test("verified December build resolves flattened selectors without named modules", () => {
  const doc = new JSDOM(
    '<div id="header" class="GamepadMode fWRX0yh9hj0-"></div><div class="l3JGrIrMK00-"></div><div class="TMbLxXO0hoY-"></div><div class="k6iWTEEifb0-"></div>',
  ).window.document;
  const roles = resolveRoles({}, "11347972");
  for (const role of ["header", "recent", "launch", "toastHost"] as const)
    assert.equal(findRole(doc, roles, role).length, 1, role);
  assert.equal(findRole(doc, resolveRoles({}, "future"), "launch").length, 0);
  assert.match(nativeCss(normalizeSettings({}), roles), /k6iWTEEifb0-/);
});

test("December 22 Steam update retains the verified selector map and exact-build safety", () => {
  const doc = new JSDOM(`
    <div class="TDMpZDgcBTU-">
      <div class="DaA-L7ruhkI-">
        <div class="Q6pMVWlnU08-">
          <div class="l3JGrIrMK00-"><div class="Ii-H-52Dzjw-"></div></div>
        </div>
      </div>
    </div>
    <div class="cTzdmBsj0u8-"></div><div class="TMbLxXO0hoY-"></div>
  `).window.document;
  const previous = resolveRoles({}, "11347972");
  const current = resolveRoles({}, "11362878");
  assert.deepEqual(current, previous);
  for (const role of [
    "homeRoot",
    "homeScroll",
    "homeRecentHost",
    "homeHero",
    "recent",
    "steamNavColumn",
    "launch",
  ] as const) {
    assert.equal(findRole(doc, current, role).length, 1, role);
    assert.equal(findRole(doc, resolveRoles({}, "11362879"), role).length, 0, role);
    assert.doesNotMatch(roleSelector(current, role), /\[class[~*]=/);
  }
  doc.defaultView!.close();
});

test("fresh Vite variable scan finds renamed semantic modules", async () => {
  const { scanClassModules } = await import("../src/theme/discovery");
  const module = { PlayButtonContainer: "new-1", PlayButton: "new-2" };
  const live = scanClassModules({
    createVarMapping: (filter) =>
      new Map(
        [["module", module]].filter(([, value]) => filter(value)) as [string, typeof module][],
      ),
  });
  assert.deepEqual(live, [module]);
  const doc = new JSDOM('<button class="new-2"></button>').window.document;
  assert.equal(findRole(doc, resolveRoles({}, "", live), "play").length, 1);
});

test("cached theme CSS is identical and invalidates for changed values, late mappings and logo", () => {
  const cache = new ThemeCssCache();
  const settings = normalizeSettings({});
  const roles = resolveRoles({}, "11347972");
  const expected = (value: typeof settings, selectors: typeof roles, logo: string) =>
    tokensCss(value) + nativeCss(value, selectors, logo);
  const initial = cache.get(settings, roles, "logo.svg");
  assert.equal(initial, expected(settings, roles, "logo.svg"));
  assert.equal(cache.get(normalizeSettings({}), resolveRoles({}, "11347972"), "logo.svg"), initial);
  const changedSettings = normalizeSettings({
    accent: "rose",
    tint: 40,
    notificationPosition: "bottom-left",
  });
  assert.equal(
    cache.get(changedSettings, roles, "logo.svg"),
    expected(changedSettings, roles, "logo.svg"),
  );
  const changed = resolveRoles(
    { gamepadUIClasses: { BasicUiRoot: "new-root", Content: "new-content" } },
    "11347972",
  );
  assert.equal(
    cache.get(changedSettings, changed, "logo.svg"),
    expected(changedSettings, changed, "logo.svg"),
  );
  assert.equal(
    cache.get(changedSettings, changed, "different.svg"),
    expected(changedSettings, changed, "different.svg"),
  );
  cache.clear();
  assert.equal(cache.get(settings, roles, "logo.svg"), initial);
});

test("a live module may change values between discovery passes without stale tokenization", () => {
  const live = { PlayButtonContainer: "a b", PlayButton: "old-class" };
  const first = resolveRoles({ classMap: [live] });
  live.PlayButton = "new-class invalid.class";
  const second = resolveRoles({ classMap: [live] });
  assert.ok(first.play.resolved.some((selector) => selector.includes("old-class")));
  assert.ok(second.play.resolved.some((selector) => selector.includes("new-class")));
  assert.ok(
    !second.play.resolved.some(
      (selector) => selector.includes("old-class") || selector.includes("invalid.class"),
    ),
  );
});

test("indexed selectors match even digit-prefixed, hyphen-prefixed and lone-hyphen class tokens", () => {
  const values = ["9abc-", "-9abc-", "0", "-", "--", "_5", "normal-Class"];
  const doc = new JSDOM(values.map((value) => `<div class="${value} extra"></div>`).join("")).window
    .document;
  for (const value of values) {
    const roles = resolveRoles({ classMap: [{ PlayButtonContainer: "wrap", PlayButton: value }] });
    assert.match(roles.play.resolved[0]!, /^\./);
    assert.deepEqual(
      findRole(doc, roles, "play").map((node) => node.className),
      [value + " extra"],
      value,
    );
  }
  doc.defaultView!.close();
});

test("verified mapped roles omit legacy scans but retain semantic and unknown-client fallback selectors", () => {
  const exact = resolveRoles({}, "11347972");
  assert.doesNotMatch(roleSelector(exact, "header"), /\[class[~*]=/);
  assert.match(roleSelector(exact, "header"), /#header.GamepadMode/);
  const unknown = resolveRoles({}, "future");
  assert.match(roleSelector(unknown, "header"), /\[class\*="header_Header_/);
  const doc = new JSDOM(
    '<div class="header_Header_old"></div><div id="header" class="GamepadMode"></div><div class="fWRX0yh9hj0-"></div>',
  ).window.document;
  assert.equal(findRole(doc, unknown, "header").length, 2);
  assert.equal(findRole(doc, exact, "header").length, 2);
  assert.ok(
    Object.values(exact).some(
      (role) => !role.resolved.length && role.fallback.some((sel) => sel.includes("[class*=")),
    ),
  );
  doc.defaultView!.close();
});

test("verified notifications paint the animated card once, not its frame", () => {
  const roles = resolveRoles({}, "11347972");
  const css = nativeCss(
    normalizeSettings({ notifications: true, notificationPosition: "top-center" }),
    roles,
  );
  assert.match(css, /:is\(\.bEkR8GP-ayA-\)\[role="alert"\] > \* \{/);
  assert.doesNotMatch(css, /:is\(\.TGHZjszXouA-,\.bEkR8GP-ayA-\)/);
  assert.match(css, /border-radius:calc\(var\(--ff-radius\)\*\.75\)/);
  assert.match(css, /max\(5vh, calc\(var\(--basicui-header-height, 40px\) \+ 8px\)\)/);
  assert.match(css, /YhW9H-T-Hto-/);
  assert.match(css, /uxNRiRH0W-8-/);
  assert.doesNotMatch(
    nativeCss(normalizeSettings({ notifications: false }), roles),
    /bEkR8GP-ayA-/,
  );
  assert.doesNotMatch(
    nativeCss(normalizeSettings({ notifications: true }), resolveRoles({}, "unknown")),
    /bEkR8GP-ayA-/,
  );
  const native = nativeCss(
    normalizeSettings({ notifications: true, notificationPosition: "steam" }),
    roles,
  );
  assert.doesNotMatch(native, /max\(5vh,/);
});
