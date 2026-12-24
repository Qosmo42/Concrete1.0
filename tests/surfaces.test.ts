import assert from "node:assert/strict";
import test from "node:test";
import { JSDOM } from "jsdom";
import { normalizeSettings } from "../src/settings";
import { VERIFIED_STAMP } from "../src/theme/currentBuild";
import { resolveRoles } from "../src/theme/discovery";
import {
  buttonCss,
  detailAndLaunchCss,
  sideMenuCss,
  powerMenuCss,
  modalBackdropCss,
  gameContextMenuCss,
} from "../src/theme/surfaces";
import { nativeCss, tokensCss } from "../src/theme/styles";

const settings = normalizeSettings({});
const roles = resolveRoles({}, VERIFIED_STAMP);

test("both real menu panels receive glass; only dedicated view backgrounds become transparent", () => {
  const css = nativeCss(settings, roles);
  assert.match(css, /cTzdmBsj0u8-.*?MpPJsmTR8Mc-/);
  assert.match(css, /QC-urYkMmYw-/);
  assert.match(sideMenuCss(settings, roles), /halRySDxfH4-.*backdrop-filter/);
  assert.match(sideMenuCss(settings, roles), /data-ff-window="menu".*background:transparent/);
  assert.doesNotMatch(
    sideMenuCss(normalizeSettings({ menus: false, qam: false }), roles),
    /data-ff-window/,
  );
  assert.match(tokensCss(settings), /--ff-glass-alpha: 0.9/);
  assert.match(tokensCss(settings), /--ff-glass-rgb: (\d+, ){2}\d+/);
});

test("buttons distinguish semantic variants, native Play, disabled and controller focus", () => {
  const css = buttonCss(settings, roles);
  assert.match(css, /\.DialogButton\.Primary[^\n]*background:linear-gradient/);
  assert.match(css, /\.DialogButton\.Destructive[^\n]*#a44852/);
  assert.match(
    css,
    /\.DialogButton:not\(:disabled,\.Disabled,\[aria-disabled=true\]\):not\(\.Primary,\.Destructive\)/,
  );
  assert.match(css, /ylRSLFomuFU-.*KdVXoRuMVqo-.*var\(--ff-accent\)/);
  assert.match(css, /_8cNcWBbOI1g-.*KdVXoRuMVqo-.*#b5b2bc/);
  assert.match(css, /\.gpfocus,:focus/);
});

test("the artwork-first layout and temporary launch hiding require exact sibling structure", () => {
  assert.doesNotMatch(
    detailAndLaunchCss(normalizeSettings({ launch: false, cinematicLaunch: false }), roles)
      .split("\n")
      .filter((line) => !line.includes("#trailerhero-style"))
      .join("\n"),
    /visibility:hidden/,
  );
  const css = detailAndLaunchCss(normalizeSettings({ launch: true, cinematicLaunch: true }), roles);
  const doc = new JSDOM(
    '<html data-frosted-fluorite><body><div class="aqfOaplliDM-"><div class="tBc3IiNaaho-"><div class="i9KcRmbfbvg-"></div></div><div class="tDK2Pg6-zpk-" id="overview"><div class="XzQVNZx-stM-"></div><div class="hKFZHHtKR24-" id="tabs"></div></div></div></body></html>',
  ).window.document;
  const hidingRule = css
    .split("\n")
    .find((line) => line.includes("visibility:hidden !important; pointer-events:none"));
  assert.ok(hidingRule);
  const selector = hidingRule.split(" {")[0]!;
  assert.equal(doc.querySelectorAll(selector).length, 0);
  const launch = doc.createElement("div");
  launch.className = "TMbLxXO0hoY-";
  doc.querySelector(".aqfOaplliDM-")!.append(launch);
  assert.equal(doc.querySelector(selector)?.id, "overview");
  launch.remove();
  assert.equal(doc.querySelectorAll(selector).length, 0);
  assert.match(css, /hKFZHHtKR24-.*margin-top:clamp/);
  assert.doesNotMatch(css, /hKFZHHtKR24-.*display:none/);
  assert.doesNotMatch(detailAndLaunchCss(settings, resolveRoles({}, "unknown")), /--ff-art-height/);
  const uncinematic = detailAndLaunchCss(
    normalizeSettings({ launch: true, cinematicLaunch: false, hideLaunchController: false }),
    roles,
  );
  assert.doesNotMatch(
    uncinematic
      .split("\n")
      .filter((line) => !line.includes("#trailerhero-style"))
      .join("\n"),
    /visibility:hidden/,
  );
  assert.doesNotMatch(uncinematic, /_51r-1jKj1wQ-.*display:none/);
});

test("shared settings material and square QAM controls work across every preset", () => {
  for (const accent of ["violet", "blue", "teal", "rose", "emerald", "amber", "custom"]) {
    const settings = normalizeSettings({ accent });
    const css = nativeCss(settings, roles, "logo.svg") + tokensCss(settings);
    assert.match(css, /OrbQbwXDhqM-.*rLxoT9L8pa8-.*background:transparent/);
    assert.match(css, /kwxrGJQL5-4-.*background:transparent/);
    assert.match(css, /data-ff-window="qam".*border-radius:0/);
    assert.match(css, /fWRX0yh9hj0-.*::after.*logo.svg/);
    assert.match(css, /ff-cloud-slot.*ff-cloud-button/);
  }
});

test("controller illustration hiding is independent of frosted launch and preserves native status", () => {
  const pristine = detailAndLaunchCss(
    normalizeSettings({ launch: false, hideLaunchController: false }),
    roles,
  );
  const standard = detailAndLaunchCss(
    normalizeSettings({ launch: false, hideLaunchController: true }),
    roles,
  );
  const frosted = detailAndLaunchCss(
    normalizeSettings({ launch: true, hideLaunchController: true }),
    roles,
  );
  assert.ok(standard.startsWith(pristine));
  assert.match(standard, /TMbLxXO0hoY-.*--controls-overview-height:0px/);
  assert.match(standard, /TMbLxXO0hoY-.*> .*_51r-1jKj1wQ-.*display:none/);
  assert.match(standard, /_9EruAXPiYy4-.*> .*FdEGsnrrHj4-.*display:none/);
  assert.match(standard, /B5WZFwiBeeg-.*> .*FdEGsnrrHj4-.*display:none/);
  assert.doesNotMatch(
    standard.slice(pristine.length),
    /D6t0gab-ikM-|B-LnKbLKnNg-|_3h5mo64BjlE-|background:|visibility:hidden/,
  );
  assert.match(frosted, /_51r-1jKj1wQ-.*display:none/);
  assert.doesNotMatch(pristine, /_51r-1jKj1wQ-.*display:none/);
});

test("menu dividers, neutral focus, Home outline and Decky title glyphs use scoped preset color", () => {
  for (const accent of ["violet", "blue", "teal", "rose", "emerald", "amber", "custom"]) {
    const css = nativeCss(normalizeSettings({ accent }), roles);
    assert.match(css, /kn3J3BWkqGc-.*background:rgba\(var\(--ff-accent-rgb\),.28\)/);
    assert.match(css, /I9gEZvVo2Eg-.*POMfRmARNdU-.*var\(--ff-focus-fill\)/);
    assert.match(css, /data-ff-native-home.*bXqaBMkoZYQ-.*outline:2px solid var\(--ff-accent\)/);
    assert.match(css, /ldDpFgRYF7Q-.*> button:has\(>svg:only-child\).*place-items:center/);
    assert.match(css, /ldDpFgRYF7Q-.*> svg.*margin:0!important/);
  }
  const disabled = nativeCss(normalizeSettings({ menus: false, qam: false, home: false }), roles);
  assert.doesNotMatch(disabled, /kn3J3BWkqGc-|ldDpFgRYF7Q-|bXqaBMkoZYQ-/);
});

test("branding is limited to the allowed main header and expanded Steam menu", () => {
  const css = nativeCss(normalizeSettings({}), roles, "logo.svg");
  const wordmark = css.split("\n").find((line) => line.includes("logo.svg"))!;
  assert.match(wordmark, /data-ff-window="main"\]\[data-ff-branding\].*#header\.GamepadMode/);
  assert.match(wordmark, /:not\(:has\(.*-RttM4rZQJw-.*input.*role=searchbox/);
  assert.match(wordmark, /pointer-events:none/);
  assert.match(css, /cTzdmBsj0u8-.*role=menu.*::before.*logo.svg/);
  assert.match(wordmark, /qvzarh029jY-/);
  assert.doesNotMatch(
    nativeCss(normalizeSettings({ branding: false }), roles, "logo.svg"),
    /logo.svg/,
  );
});

test("expanded Steam sidebar widens its native host and closes completely", () => {
  const css = nativeCss(normalizeSettings({}), roles);
  const nav = css.split("\n").find((line) => line.includes("margin-left:0!important;width:260px"))!;
  assert.match(nav, /vmUN9Pgmwks-.*cTzdmBsj0u8-.*role=menu.*_1dYGeZbWvl8-.*sqoqMrIC9GY-/);
  assert.match(
    nav,
    /max-width:100%;border-radius:0 var\(--ff-radius\) var\(--ff-radius\) 0!important/,
  );
  assert.match(css, /mV0XPo884B8-.*:not\(.*_3FEhYVFYlLs-.*width:260px!important/);
  assert.match(css, /cTzdmBsj0u8-.*:not\(.*Hba2RJde8ao-.*transform:translateX\(-100%\)!important/);
  assert.match(css, /cTzdmBsj0u8-.*kT2EQLNh0vw-.*width:100%!important/);
  assert.match(css, /cTzdmBsj0u8-.*K8qCeOKfwRI-.*padding-left:24px!important/);
  assert.match(css, /cTzdmBsj0u8-.*::before.*max-width:182\.4px/);
  assert.doesNotMatch(
    nativeCss(normalizeSettings({ menus: false }), roles),
    /width:260px!important/,
  );
  assert.doesNotMatch(
    nativeCss(normalizeSettings({}), resolveRoles({}, "unknown")),
    /width:260px!important/,
  );
});

test("Power is a single frosted panel, shared row accent, scoped backdrop and no irrelevant menus", () => {
  const css = powerMenuCss(settings, roles);
  assert.match(
    modalBackdropCss(settings, roles, "full"),
    /\.BasicUIContextMenu \{ background:rgba\(10,12,18,\.28\).*blur\(var\(--ff-blur\)\)/,
  );
  assert.match(css, /MTKb4J7AMgY-.*OFr-eEHnljA-.*background:transparent!important/);
  assert.match(css, /O19fZ13-A5w-.*I9gEZvVo2Eg-.*background:var\(--ff-focus-fill\)/);
  assert.match(sideMenuCss(settings, roles), /K8qCeOKfwRI-.*background:var\(--ff-focus-fill\)/);
  assert.equal(powerMenuCss(normalizeSettings({ menus: false }), roles), "");
  assert.equal(powerMenuCss(settings, resolveRoles({}, "unknown")), "");
});
test("Only native Home carousel receives the new themed pulse; reduced effects retains static accent", () => {
  const css = nativeCss(settings, roles);
  assert.match(css, /data-ff-native-home.*eOVDqb2TKgI-.*bXqaBMkoZYQ-.*animation:ffHomeRingPulse/);
  assert.match(css, /Ii-H-52Dzjw-.*mask-image:linear-gradient\(#000000d9 0%,#000 25% 86%/);
  assert.doesNotMatch(
    nativeCss(normalizeSettings({ reducedEffects: true }), roles),
    /ffHomeRingPulse/,
  );
  assert.doesNotMatch(
    nativeCss(normalizeSettings({ home: false }), roles),
    /ffHomeRingPulse|25% 86%/,
  );
});

test("shared backdrop follows the active native modal, not the previous Power instance", () => {
  const css = modalBackdropCss(settings, roles, "full");
  const rules = [...css.matchAll(/([^{}]+)\{([^{}]+)\}/g)].map(([, selector, body]) => ({
    selector: selector!.trim(),
    body: body!,
  }));
  const frost = rules.find(
    (r) =>
      r.selector.endsWith("> .ModalOverlayBackground") && r.body.includes("blur(var(--ff-blur))"),
  )!;
  const contextClear = rules.find(
    (r) =>
      r.selector.endsWith("> .ModalOverlayBackground") && r.body.includes("background:transparent"),
  )!;
  const clear = rules[0]!;
  const card = rules.find((r) => r.selector.endsWith(".DialogContent.GenericConfirmDialog"))!;
  function fixture(active: string, gamepad = true) {
    return new JSDOM(`<html data-frosted-fluorite><body class="BasicUI">
      <main id="settings-page" class="_17-NpD8qRAE- mORFK1ZCuIg-"><div id="ordinary" class="DialogContent GenericConfirmDialog"></div></main>
      <div id="overlay" class="FullModalOverlay ${gamepad ? "GamepadMode" : "DesktopUI"}">
        <div id="scrim" class="ModalOverlayContent ModalOverlayBackground"></div>
        <div class="ModalOverlayContent inactive"><div class="BasicUIContextMenu" data-ff-power-menu></div></div>
        <div id="layer" class="ModalOverlayContent active">${active}</div>
      </div></body></html>`).window.document;
  }
  for (const inner of [
    '<div id="position" class="_4UYxIKgcQq4-"><div id="panel" class="DialogContent GenericConfirmDialog QnJz-rF9K6E-">Switching to Desktop</div></div>',
    '<div id="position" class="_4UYxIKgcQq4-"><div id="panel" class="DialogContent GenericConfirmDialog">Shutdown</div></div>',
    '<div id="position" class="_4UYxIKgcQq4-"><div id="panel" class="DialogContent GenericConfirmDialog">Restart</div></div>',
    '<div id="position" class="_4UYxIKgcQq4-"><div id="panel" class="DialogContent GenericConfirmDialog">Uninstall game?</div></div>',
    '<div id="position" class="_4UYxIKgcQq4-"><div id="panel" class="DialogContent GenericConfirmDialog">Sign out?</div></div>',
  ]) {
    const doc = fixture(inner);
    assert.equal(doc.querySelector(frost.selector)?.id, "scrim");
    assert.equal(doc.querySelector(contextClear.selector), null);
    assert.equal(doc.querySelector(card.selector)?.id, "panel");
    assert.deepEqual(
      [...doc.querySelectorAll(clear.selector)].map((el) => el.id),
      ["overlay", "layer", "position"],
    );
    assert.equal(doc.querySelector("#ordinary")!.matches(card.selector), false);
  }
  const context = fixture(
    '<div id="position" class="_4UYxIKgcQq4-"><div class="BasicUIContextMenu">Options</div></div>',
  );
  assert.equal(context.querySelector(contextClear.selector)?.id, "scrim");
  for (const inner of [
    '<div class="_4UYxIKgcQq4-"><div class="mORFK1ZCuIg- DialogContent GenericConfirmDialog">Settings</div></div>',
    '<div class="_4UYxIKgcQq4-"><div class="_17-NpD8qRAE- DialogContent">Settings</div></div>',
    '<div class="_0EiwrYogAFg-">Fade to black</div>',
    '<div class="s-Q3Zx6Bdrs-">Suspending</div>',
    "<div>Unrecognized security screen</div>",
  ]) {
    const doc = fixture(inner);
    assert.equal(doc.querySelector(frost.selector), null);
    assert.equal(doc.querySelector(clear.selector), null);
    assert.equal(doc.querySelector(card.selector), null);
  }
  assert.equal(
    fixture('<div class="DialogContent GenericConfirmDialog">Confirm</div>', false).querySelector(
      frost.selector,
    ),
    null,
  );
  assert.equal(modalBackdropCss(normalizeSettings({ menus: false }), roles), "");
});

test("dialog glass never paints full-screen modal wrappers during a handoff", () => {
  for (const [stamp, position, content] of [
    [VERIFIED_STAMP, "_4UYxIKgcQq4-", "lEqqqt0n--k-"],
    ["future", "changed-position", "changed-dialog"],
    ["future", "gamepaddialog_ModalPosition", "gamepaddialog_GamepadDialogContent"],
  ]) {
    const mapped = resolveRoles(
      position.startsWith("gamepaddialog_")
        ? {}
        : { gamepadDialogClasses: { GamepadDialogContent: content, ModalPosition: position } },
      stamp,
    );
    for (const frost of ["native-surfaces", "full"] as const) {
      const css = nativeCss(settings, mapped, "", frost);
      const glassRules = [...css.matchAll(/([^{}]+)\{([^{}]+)\}/g)]
        .filter(([, , body]) => body!.includes("background: var(--ff-glass) !important"))
        .map(([, selector]) => selector!.trim());
      const tintRules = [...css.matchAll(/([^{}]+)\{([^{}]+)\}/g)]
        .filter(([, , body]) => body!.includes("background-color: rgba(var(--ff-glass-rgb),.26)"))
        .map(([, selector]) => selector!.trim());
      const doc = new JSDOM(`<html data-frosted-fluorite><body class="BasicUI">
        <div id="overlay" class="FullModalOverlay GamepadMode gamepadui_GamepadDialogOverlay" role="dialog" aria-modal="true">
          <div class="ModalOverlayBackground ModalOverlayContent"></div>
          <div id="outgoing" class="ModalOverlayContent active" role="dialog" aria-modal="true">
            <div id="old-position" class="${position} gamepadui_GamepadDialogOverlay">
              <div id="old-card" class="${content} DialogContent GenericConfirmDialog">Switch to Desktop?</div>
            </div>
          </div>
          <div id="incoming" class="ModalOverlayContent inactive ${position}" role="dialog" aria-modal="true">
            <div id="new-position" class="${position}" role="dialog" aria-modal="true">
              <div id="new-card" class="${content} DialogContent GenericConfirmDialog">Switching to Desktop...</div>
            </div>
          </div>
        </div>
        <div id="ordinary" role="dialog" aria-modal="true">Ordinary dialog</div>
        <div id="standalone-overlay" class="gamepadui_GamepadDialogOverlay"></div>
      </body></html>`).window.document;
      const painted = (id: string) =>
        glassRules.some((selector) => doc.getElementById(id)!.matches(selector));
      const tinted = (id: string) =>
        tintRules.some((selector) => doc.getElementById(id)!.matches(selector));
      assert.equal(tinted("overlay"), false);
      assert.equal(tinted("old-position"), false);
      assert.equal(tinted("standalone-overlay"), true);
      for (const [outgoing, incoming] of [
        ["active", "inactive"],
        ["inactive", "inactive"],
        ["inactive", "active"],
      ]) {
        doc.getElementById("outgoing")!.className = `ModalOverlayContent ${outgoing}`;
        doc.getElementById("incoming")!.className = `ModalOverlayContent ${incoming} ${position}`;
        for (const id of ["overlay", "outgoing", "incoming", "old-position", "new-position"])
          assert.equal(painted(id), false, `${stamp} ${frost} ${outgoing}/${incoming}: ${id}`);
        for (const id of ["old-card", "new-card", "ordinary"])
          assert.equal(painted(id), true, `${stamp} ${frost}: ${id}`);
      }
    }
  }
});

test("native game context menus use one glass panel per submenu and preserve Power and settings", () => {
  const css = gameContextMenuCss(settings, roles);
  const rules = [...css.matchAll(/([^{}]+)\{([^{}]+)\}/g)].map(([, selector, body]) => ({
    selector: selector!.trim(),
    body: body!,
  }));
  const doc = new JSDOM(`<html data-frosted-fluorite><body>
    <div class="BasicUIContextMenu">
      <div id="outer" class="MTKb4J7AMgY-">
        <div id="game" class="OFr-eEHnljA- AjGNGR6Osiw-">
          <div id="selected" class="O19fZ13-A5w- I9gEZvVo2Eg- Play">Play</div>
          <div id="disabled" class="O19fZ13-A5w- I9gEZvVo2Eg- disabled">Unavailable</div>
        </div>
        <div id="submenu" class="OFr-eEHnljA-">
          <div id="subselected" class="O19fZ13-A5w- gpfocus">Properties</div>
        </div>
      </div>
    </div>
    <div class="BasicUIContextMenu" data-ff-power-menu>
      <div id="power" class="MTKb4J7AMgY-"><div class="OFr-eEHnljA-"><div class="O19fZ13-A5w- gpfocus">Sleep</div></div></div>
    </div>
    <div class="DialogDropDownMenu"><div class="OFr-eEHnljA-">Setting</div></div>
    </body></html>`).window.document;
  const ids = (selector: string) => [...doc.querySelectorAll(selector)].map((e) => e.id);
  assert.deepEqual(ids(rules[0]!.selector), ["outer"]);
  assert.match(rules[0]!.body, /backdrop-filter:none!important/);
  assert.deepEqual(
    ids(rules.find((r) => r.body.includes("background:linear-gradient"))!.selector),
    ["game", "submenu"],
  );
  assert.deepEqual(
    ids(rules.find((r) => r.body.includes("background:var(--ff-focus-fill)"))!.selector),
    ["selected", "subselected"],
  );
  for (const rule of rules) assert.ok(!doc.querySelector("#power")!.matches(rule.selector));
  assert.equal(gameContextMenuCss(normalizeSettings({ menus: false }), roles), "");
  assert.equal(gameContextMenuCss(settings, resolveRoles({}, "unknown")), "");
  assert.ok(nativeCss(settings, roles).includes(css));
});

test("closed scrim optimization matches only positively identified closed scrims", () => {
  const full = sideMenuCss(settings, roles, "full");
  const visible = sideMenuCss(settings, roles, "visible-scrims");
  const guard = visible
    .split("\n")
    .find(
      (line) => line.includes("qvzarh029jY-") && line.includes("backdrop-filter:none!important"),
    );
  assert.ok(guard);
  assert.equal(visible.replace(guard + "\n", ""), full);
  const doc = new JSDOM(
    '<html data-frosted-fluorite><body><div id="closed" class="_85W1mzCisHc- halRySDxfH4-"></div><div id="open" class="_85W1mzCisHc- halRySDxfH4- qvzarh029jY-"></div><div id="different" class="halRySDxfH4-"></div></body></html>',
  ).window.document;
  const selector = guard.split("{")[0]!.trim();
  assert.deepEqual(
    [...doc.querySelectorAll(selector)].map((el) => el.id),
    ["closed"],
  );
  doc.querySelector("#closed")!.classList.add("qvzarh029jY-");
  assert.equal(doc.querySelectorAll(selector).length, 0);
  doc.querySelector("#open")!.classList.remove("qvzarh029jY-");
  assert.deepEqual(
    [...doc.querySelectorAll(selector)].map((el) => el.id),
    ["open"],
  );
  assert.doesNotMatch(
    sideMenuCss(normalizeSettings({ menus: false, qam: false }), roles, "visible-scrims"),
    /halRySDxfH4-/,
  );
});

test("one active overlay retains the exact host frost and changes only other filter values", () => {
  const visible = nativeCss(settings, roles, "logo.svg", "visible-scrims");
  const overlay = nativeCss(settings, roles, "logo.svg", "overlay-only");
  const normalizeFilter = (css: string) =>
    css.replace(/((?:-webkit-)?backdrop-filter:\s*)[^;{}!]+/g, "$1FILTER");
  // Filter changes alone: don't alter layout, color, opacity, radius or behavioral rules.
  assert.equal(normalizeFilter(visible), normalizeFilter(overlay));
  const scrim = sideMenuCss(settings, roles, "overlay-only");
  assert.equal(scrim, sideMenuCss(settings, roles, "visible-scrims"));
  const modal = modalBackdropCss(settings, roles, "overlay-only");
  assert.match(modal, /ModalOverlayBackground[^\n]*backdrop-filter:blur/);
  assert.match(modal, /BasicUIContextMenu[^\n]*backdrop-filter:blur/);
  assert.doesNotMatch(
    detailAndLaunchCss(settings, roles, "overlay-only"),
    /backdrop-filter:\s*blur/,
  );
  const liveFilters = overlay.split("\n").filter((line) => /backdrop-filter:\s*blur/.test(line));
  assert.ok(liveFilters.length >= 3);
  assert.ok(
    liveFilters.every((line) =>
      /halRySDxfH4-|ModalOverlayBackground|BasicUIContextMenu/.test(line),
    ),
    liveFilters.join("\n"),
  );
});

test("changing frost policy invalidates CSS cache and returns exact full theme", async () => {
  const { ThemeCssCache } = await import("../src/theme/styles");
  const cache = new ThemeCssCache();
  const full = cache.get(settings, roles, "logo.svg");
  assert.notEqual(cache.get(settings, roles, "logo.svg", "visible-scrims"), full);
  assert.notEqual(cache.get(settings, roles, "logo.svg", "overlay-only"), full);
  assert.equal(cache.get(settings, roles, "logo.svg"), full);
});

test("normal native frost keeps all existing panel styling and only changes filter declarations", () => {
  const clearFilters = (css: string) =>
    css.replace(/((?:-webkit-)?backdrop-filter:\s*)[^;{}!]+/g, "$1FILTER");
  for (const accent of ["violet", "blue", "teal", "rose", "emerald", "amber", "custom"]) {
    const settings = normalizeSettings({ accent, launch: true, cinematicLaunch: true });
    for (const render of [detailAndLaunchCss, powerMenuCss, gameContextMenuCss])
      assert.equal(
        clearFilters(render(settings, roles)),
        clearFilters(render(settings, roles, "full")),
      );
    const css = nativeCss(settings, roles);
    assert.doesNotMatch(css, /backdrop-filter:[^;{}]*saturate\(|#Main[^{}]*\{\s*filter:blur/);
    assert.doesNotMatch(css, /will-change:[^;{}]*filter/);
  }
  const noBlur = nativeCss(normalizeSettings({ blur: 0 }), roles);
  const reduced = nativeCss(normalizeSettings({ reducedEffects: true }), roles);
  assert.doesNotMatch(noBlur, /backdrop-filter:\s*blur\(/);
  assert.doesNotMatch(reduced, /backdrop-filter:\s*blur\(/);
  const withoutGeometry = normalizeSettings({ menus: false, qam: false });
  assert.equal(modalBackdropCss(withoutGeometry, roles), "");
  assert.doesNotMatch(sideMenuCss(withoutGeometry, roles), /halRySDxfH4-/);
});

test("native frost selects only a populated standalone context or the native modal background", () => {
  const css = modalBackdropCss(settings, roles);
  const rules = [...css.matchAll(/([^{}]+)\{([^{}]+)\}/g)].map(([, selector, body]) => ({
    selector: selector!.trim(),
    body: body!,
  }));
  const standalone = rules.find(
    (r) =>
      r.selector.includes(":not(.FullModalOverlay *)") && r.body.includes("blur(var(--ff-blur))"),
  )!;
  const native = rules.find(
    (r) =>
      r.selector.endsWith("> .ModalOverlayBackground") && r.body.includes("blur(var(--ff-blur))"),
  )!;
  const suppression = rules.find(
    (r) =>
      r.selector.includes(":not(.FullModalOverlay *)") &&
      r.selector.endsWith("> .ModalOverlayBackground"),
  )!;
  assert.ok(standalone && native && suppression);
  const doc = new JSDOM(`<html data-frosted-fluorite><body class="BasicUI">
    <div class="FullModalOverlay GamepadMode"><div id="scrim" class="ModalOverlayContent ModalOverlayBackground"></div>
      <div id="layer" class="ModalOverlayContent inactive"></div></div>
    <div id="context" class="BasicUIContextMenu _8DByIe8Ea8E-"><div class="MTKb4J7AMgY-"><div id="list" class="OFr-eEHnljA-"></div></div></div>
  </body></html>`).window.document;
  const ctx = doc.getElementById("context")!;
  const layer = doc.getElementById("layer")!;
  assert.equal(doc.querySelector(standalone.selector), ctx);
  assert.equal(doc.querySelector(native.selector), null);
  const list = doc.getElementById("list")!;
  const parent = list.parentElement!;
  list.remove();
  assert.equal(doc.querySelector(standalone.selector), null);
  parent.append(list);
  layer.classList.replace("inactive", "active");
  layer.append(ctx);
  assert.equal(doc.querySelector(standalone.selector), null);
  assert.equal(doc.querySelector(native.selector)?.id, "scrim");
  doc.body.append(ctx);
  layer.innerHTML = '<div class="DialogContent GenericConfirmDialog">Confirm</div>';
  assert.equal(doc.querySelector(standalone.selector), ctx);
  assert.equal(doc.querySelector(suppression.selector)?.id, "scrim");
  ctx.remove();
  assert.equal(doc.querySelector(suppression.selector), null);
  assert.equal(doc.querySelector(native.selector)?.id, "scrim");
  doc.defaultView!.close();
});

test("normal side panels use Steam's measured footer with a native 40px fallback", () => {
  const css = sideMenuCss(settings, roles);
  assert.match(
    css,
    /mV0XPo884B8-.*:not\(.*_3FEhYVFYlLs-.*height:calc\(100% - \(max\(40px,var\(--gamepadui-current-footer-height,40px\)\) - 40px\)\)/,
  );
  assert.match(
    css,
    /data-ff-window="main".*cTzdmBsj0u8-.*height:calc\(100% - var\(--basicui-header-height,40px\) - max\(40px,var\(--gamepadui-current-footer-height,40px\)\)\)/,
  );
  assert.match(
    css,
    /vAH3wKorak0-.*:not\(.*nCn4C6x8X-Y-.*-eJ3d4HHysw-.*bottom:max\(40px,var\(--gamepadui-current-footer-height,40px\)\)/,
  );
  assert.match(
    css,
    /vAH3wKorak0-.*zubxFHIEp78-.*height:calc\(100% - var\(--basicui-header-height,40px\) - max\(40px,var\(--gamepadui-current-footer-height,40px\)\)\)/,
  );
  assert.doesNotMatch(
    sideMenuCss(normalizeSettings({ menus: false, qam: true }), roles),
    /mV0XPo884B8-/,
  );
  assert.doesNotMatch(
    sideMenuCss(normalizeSettings({ menus: true, qam: false }), roles),
    /vAH3wKorak0-/,
  );
  assert.doesNotMatch(
    sideMenuCss(settings, resolveRoles({}, "unknown")),
    /gamepadui-current-footer-height/,
  );
});

test("clean game page uses a decorative down cue without changing the action dock", () => {
  const css = detailAndLaunchCss(settings, roles);
  const cue = css.split("\n").find((line) => line.includes("bottom:5px;left:50%"))!;
  assert.match(
    cue,
    /aqfOaplliDM-.*:not\(:has\(> .*TMbLxXO0hoY-.*> .*tDK2Pg6-zpk-.*XzQVNZx-stM-.*::before/,
  );
  assert.match(cue, /width:10px;height:10px;transform:translateX\(-50%\) rotate\(45deg\)/);
  assert.match(
    cue,
    /border-right:2px solid var\(--ff-text\);border-bottom:2px solid var\(--ff-text\)/,
  );
  assert.match(cue, /pointer-events:none/);
  assert.match(css, /tDK2Pg6-zpk-.*XzQVNZx-stM-.*position:relative;/);
  assert.match(css, /prefers-reduced-motion:no-preference.*ffDetailCaret/);
  const reduced = detailAndLaunchCss(normalizeSettings({ reducedEffects: true }), roles);
  assert.match(reduced, /bottom:5px;left:50%/);
  assert.doesNotMatch(reduced, /ffDetailCaret/);
  for (const overrides of [{ cleanDetails: false }, { gameDetails: false }]) {
    assert.doesNotMatch(
      detailAndLaunchCss(normalizeSettings(overrides), roles),
      /ffDetailCaret|bottom:5px;left:50%/,
    );
  }
  assert.doesNotMatch(detailAndLaunchCss(settings, resolveRoles({}, "unknown")), /ffDetailCaret/);
});

test("game and cinematic logos have independent responsive bounds and visibility", () => {
  const css = detailAndLaunchCss(settings, roles);
  assert.match(
    css,
    /width:min\(30vw,55vh\)!important;height:min\(20vh,calc\(\(100% - var\(--ff-hltb-clearance,0px\)\) \* \.36\)\)/,
  );
  assert.match(css, /width:min\(48vw,85vh\)!important;height:28vh/);
  assert.match(css, /object-fit:contain!important;object-position:left bottom/);
  assert.match(css, /object-fit:contain!important;object-position:center/);
  assert.match(
    css,
    /inset:auto auto calc\(var\(--ff-dock-overlap\) \+ max\(12px,2vh\) \+ var\(--ff-hltb-clearance,0px\)\) clamp\(16px,3vw,64px\)/,
  );
  const larger = detailAndLaunchCss(
    normalizeSettings({ gameLogoSize: 150, launchLogoSize: 60 }),
    roles,
  );
  assert.match(
    larger,
    /width:min\(45vw,82.5vh\)!important;height:min\(30vh,calc\(\(100% - var\(--ff-hltb-clearance,0px\)\) \* \.36\)\)/,
  );
  assert.match(larger, /width:min\(28.8vw,51vh\)!important;height:16.8vh/);
  const hiddenHero = detailAndLaunchCss(normalizeSettings({ showGameLogo: false }), roles);
  assert.doesNotMatch(hiddenHero, /object-position:left bottom/);
  assert.match(hiddenHero, /i9KcRmbfbvg-.*img.*visibility:hidden/);
  assert.match(hiddenHero, /object-position:center/);
  const hiddenLaunch = detailAndLaunchCss(normalizeSettings({ showLaunchLogo: false }), roles);
  assert.match(hiddenLaunch, /b7oLKTf-hV0-.*img.*visibility:hidden/);
  assert.match(hiddenLaunch, /object-position:left bottom/);
  assert.doesNotMatch(hiddenLaunch, /object-position:center/);
  assert.doesNotMatch(
    detailAndLaunchCss(normalizeSettings({ cleanDetails: false }), roles),
    /object-position:left bottom/,
  );
  assert.doesNotMatch(
    detailAndLaunchCss(normalizeSettings({ cinematicLaunch: false }), roles),
    /object-position:center/,
  );
  assert.doesNotMatch(
    detailAndLaunchCss(settings, resolveRoles({}, "unknown")),
    /object-position:/,
  );
});

test("logo placement is restricted to recognized artwork roots and leaves the dock geometry alone", () => {
  const css = detailAndLaunchCss(settings, roles);
  const line = css.split("\n").find((line) => line.includes("width:min(30vw,55vh)"))!;
  assert.ok(line);
  assert.match(line, /i9KcRmbfbvg-.* > :is\(/);
  assert.match(line, /hNHwGI-JZlg-.*nE-LwRJzvNM-/);
  assert.match(line, /:not\(:has\(.*button,input,\[role=button\]\)\)/);
  const dockRules = (text: string) =>
    text
      .split("\n")
      .filter((line) => line.includes("XzQVNZx-stM-") && !line.includes("ff-art-height"));
  assert.deepEqual(
    dockRules(
      detailAndLaunchCss(normalizeSettings({ gameLogoSize: 60, launchLogoSize: 150 }), roles),
    ),
    dockRules(css),
  );
});

test("HLTB default styling overlays only the library row without changing clean layouts", () => {
  const css = detailAndLaunchCss(settings, roles);
  const doc = new JSDOM(`<html data-frosted-fluorite><body>
    <div class="aqfOaplliDM-"><div class="tBc3IiNaaho-"><div class="i9KcRmbfbvg-"></div></div>
    <div id="hltb-for-deck"><div id="bar" class="hltb-info"></div></div>
    <div class="tDK2Pg6-zpk-"></div></div>
    <div class="hltb-info" id="store"></div></body></html>`).window.document;
  const offset = css
    .split("\n")
    .find(
      (line) =>
        line.includes("hltb-info") && line.includes("bottom:calc(var(--ff-dock-overlap) + 6px)"),
    )!;
  assert.ok(offset);
  const selector = offset.split(" {")[0]!;
  const bar = doc.querySelector("#bar")!;
  assert.equal(doc.querySelector(selector), bar);
  assert.match(offset, /position:absolute!important/);
  const wrapper = css
    .split("\n")
    .find((line) => line.includes("#hltb-for-deck") && line.includes("height:0!important"))!;
  const clearance = css
    .split("\n")
    .find((line) => line.includes("--ff-hltb-clearance:var(--ff-detail-hltb-height"))!;
  assert.equal(doc.querySelector(wrapper.split(" {")[0]!), bar.parentElement);
  assert.equal(doc.querySelector(clearance.split(" {")[0]!), bar.parentElement!.parentElement);
  for (const mode of ["hltb-info-clean", "hltb-info-clean-default"]) {
    bar.classList.add(mode);
    assert.equal(doc.querySelector(selector), null);
    assert.equal(doc.querySelector(wrapper.split(" {")[0]!), null);
    assert.equal(doc.querySelector(clearance.split(" {")[0]!), null);
    bar.classList.remove(mode);
  }
  assert.doesNotMatch(
    detailAndLaunchCss(normalizeSettings({ cleanDetails: false }), roles),
    /hltb-for-deck/,
  );
  assert.doesNotMatch(
    detailAndLaunchCss(normalizeSettings({ gameDetails: false }), roles),
    /hltb-for-deck/,
  );
});

test("QAM header profile is shared by native, Decky and custom tabs, and disabled with QAM styling", () => {
  const css = nativeCss(settings, roles);
  const doc = new JSDOM(`<html data-frosted-fluorite><body><div class="QC-urYkMmYw-">
  <div class="ldDpFgRYF7Q-" id="native">Notifications</div>
  <div class="ldDpFgRYF7Q-" id="decky"><div>Decky</div><button><svg></svg></button><button><svg></svg></button></div>
  <div class="ldDpFgRYF7Q-" id="custom"><button><svg></svg></button><div>Plugin</div></div>
  </div><div class="ldDpFgRYF7Q-" id="outside">Unrelated</div></body></html>`).window.document;
  const profile = css.split("\n").find((line) => line.includes("min-height:44px!important"))!;
  const selector = profile.slice(0, profile.indexOf("{"));
  assert.deepEqual(
    [...doc.querySelectorAll(selector)].map((el) => el.id),
    ["native", "decky", "custom"],
  );
  assert.doesNotMatch(
    nativeCss(normalizeSettings({ qam: false }), roles),
    /min-height:44px!important/,
  );
});

test("TrailerHero compatibility is scoped to its installed stylesheet and clean logo layout", () => {
  const css = detailAndLaunchCss(settings, roles);
  const rules = css.split("\n").filter((line) => line.includes("#trailerhero-style"));
  assert.ok(
    rules.some((line) =>
      line.includes("inset:0!important;width:100%!important;height:100%!important"),
    ),
  );
  assert.ok(
    rules.some((line) =>
      line.includes(
        "position:relative!important;inset:auto!important;width:100%!important;height:100%!important",
      ),
    ),
  );
  assert.ok(
    rules.some(
      (line) =>
        line.includes("img:not(.trailerhero-logo)") && line.includes("width:min(30vw,55vh)"),
    ),
  );
  assert.ok(
    rules.some((line) => line.includes("filter:none!important;pointer-events:none!important")),
  );
  assert.ok(
    rules.some(
      (line) =>
        line.includes(".trailerhero-logo.trailerhero-visible") &&
        line.includes("visibility:hidden"),
    ),
  );
  assert.doesNotMatch(
    detailAndLaunchCss(normalizeSettings({ cleanDetails: false }), roles),
    /#trailerhero-style/,
  );
  assert.doesNotMatch(
    detailAndLaunchCss(normalizeSettings({ gameDetails: false }), roles),
    /#trailerhero-style/,
  );
});
