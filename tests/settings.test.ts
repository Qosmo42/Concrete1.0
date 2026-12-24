import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { DEFAULTS, normalizeSettings, accentColor } from "../src/settings";

test("first-run defaults match the approved design", () => {
  const settings = normalizeSettings({});
  assert.equal(settings.enabled, true);
  assert.equal(settings.shape, "portrait");
  assert.equal(settings.centered, false);
  assert.equal(settings.background, "static");
  assert.equal(settings.notificationPosition, "top-center");
  assert.equal(settings.accent, "violet");
  assert.equal(settings.showNews, false);
  assert.equal(settings.tint, 65);
  assert.equal(settings.radius, 22);
  assert.equal(settings.notificationOpacity, 85);
  assert.equal(settings.carouselGap, 4);
  assert.equal(settings.feed, "page");
  assert.equal(settings.hideLaunchController, true);
  assert.equal(settings.launch, true);
  assert.equal(settings.cinematicLaunch, true);
  assert.equal(settings.showGameLogo, true);
  assert.equal(settings.showLaunchLogo, true);
  assert.equal(settings.gameLogoSize, 100);
  assert.equal(settings.launchLogoSize, 100);
  assert.deepEqual(settings, DEFAULTS);
});

test("persisted settings are clamped, typed and safe for CSS", () => {
  const settings = normalizeSettings({
    enabled: "yes",
    shape: "zigzag",
    blur: 999999,
    radius: -30,
    carouselSize: NaN,
    customAccent: "#abc; color: red",
    collections: [
      { id: "ok", name: "  Favorites  ", appIds: [1, 2, 2, -5, "7", 0] },
      { id: "ok", name: "duplicate", appIds: [3] },
      { id: "bad id", name: "Invalid" },
    ],
  });
  assert.equal(settings.enabled, true);
  assert.equal(settings.shape, "portrait");
  assert.equal(settings.blur, 36);
  assert.equal(settings.radius, 0);
  assert.equal(settings.carouselSize, 100);
  assert.equal(settings.customAccent, DEFAULTS.customAccent);
  assert.deepEqual(settings.collections, [{ id: "ok", name: "Favorites", appIds: [1, 2] }]);
});

test("custom colors and configurable layouts round-trip", () => {
  const settings = normalizeSettings({
    ...DEFAULTS,
    accent: "custom",
    customAccent: "#00ab12",
    shape: "square",
    notificationPosition: "top-center",
    centered: false,
  });
  assert.equal(accentColor(settings), "#00ab12");
  assert.equal(settings.shape, "square");
  assert.equal(settings.notificationPosition, "top-center");
  assert.equal(settings.centered, false);
});

test("Alpha 3 material defaults migrate, personalized settings remain", () => {
  const old = normalizeSettings({ schema: 1, opacity: 74, blur: 22, shape: "square" });
  assert.equal(old.schema, 5);
  assert.equal(old.opacity, 90);
  assert.equal(old.blur, 16);
  assert.equal(old.shape, "square");
  const customized = normalizeSettings({ schema: 1, opacity: 85, blur: 12, accent: "teal" });
  assert.equal(customized.opacity, 85);
  assert.equal(customized.blur, 12);
  assert.equal(customized.accent, "teal");
  assert.equal(normalizeSettings({ schema: 2, opacity: 74, blur: 22 }).opacity, 74);
});
test("Alpha 4 preset migration preserves edits and validates the new controls", () => {
  const old = { schema: 2, tint: 34, opacity: 55, blur: 28, radius: 16 };
  assert.equal(normalizeSettings(old).opacity, 90);
  assert.equal(normalizeSettings({ ...old, tint: 42 }).opacity, 55);
  assert.equal(normalizeSettings({ ...old, feed: "inline" }).opacity, 55);
  assert.equal(normalizeSettings({ feed: "other" }).feed, "page");
  assert.equal(accentColor(normalizeSettings({ accent: "emerald" })), "#37d99a");
});
test("previous dashboard opt-outs migrate once and new opt-outs stick", () => {
  const migrated = normalizeSettings({ schema: 2, enabled: true, home: false });
  assert.equal(migrated.home, true);
  assert.equal(normalizeSettings({ ...migrated, home: false }).home, false);
  assert.equal(normalizeSettings({ schema: 2, enabled: false }).enabled, false);
});

test("cinematic launch is the new default, with existing preferences preserved", () => {
  assert.equal(normalizeSettings({}).launch, true);
  assert.equal(normalizeSettings({}).cinematicLaunch, true);
  const existing = normalizeSettings({ schema: 5, launch: false, cinematicLaunch: false });
  assert.equal(existing.launch, false);
  assert.equal(existing.cinematicLaunch, false);
  assert.equal(normalizeSettings({ schema: 3, launch: true, cinematicLaunch: true }).launch, false);
  assert.equal(normalizeSettings({ schema: 4, launch: true, cinematicLaunch: true }).launch, true);
});

test("Alpha 9 migration keeps hidden mode and custom spacing but removes inline mode", () => {
  assert.equal(normalizeSettings({ schema: 4, feed: "inline", carouselGap: 12 }).feed, "page");
  assert.equal(normalizeSettings({ schema: 4, feed: "inline", carouselGap: 12 }).carouselGap, 4);
  assert.equal(normalizeSettings({ schema: 4, feed: "hidden", carouselGap: 8 }).feed, "hidden");
  assert.equal(normalizeSettings({ schema: 4, feed: "hidden", carouselGap: 8 }).carouselGap, 8);
  assert.equal(normalizeSettings({ schema: 5, carouselGap: 12 }).carouselGap, 12);
  assert.equal(normalizeSettings({ schema: 4 }).hideLaunchController, true);
  assert.equal(
    normalizeSettings({ schema: 5, hideLaunchController: false, launch: false })
      .hideLaunchController,
    false,
  );
});

test("approved settings file is the exact first-run preset and normalizes unchanged", () => {
  const approved = JSON.parse(
    readFileSync(new URL("./fixtures/approved-defaults.json", import.meta.url), "utf8"),
  );
  assert.deepEqual(DEFAULTS, approved);
  assert.deepEqual(normalizeSettings({}), approved);
  assert.deepEqual(normalizeSettings(approved), approved);
});
test("current-schema saved preferences do not migrate to the new default preset", () => {
  const saved = {
    ...DEFAULTS,
    tint: 34,
    radius: 16,
    centered: true,
    background: "spotlight",
    notificationOpacity: 88,
    notificationPosition: "bottom-center",
    enabled: false,
    accent: "emerald",
  };
  assert.deepEqual(normalizeSettings(saved), saved);
});

test("logo controls migrate additively, independently and clamp their percent sizes", () => {
  const settings = normalizeSettings({
    schema: 5,
    showGameLogo: false,
    gameLogoSize: 999,
    showLaunchLogo: true,
    launchLogoSize: -100,
  });
  assert.equal(settings.showGameLogo, false);
  assert.equal(settings.showLaunchLogo, true);
  assert.equal(settings.gameLogoSize, 150);
  assert.equal(settings.launchLogoSize, 60);
  assert.deepEqual(normalizeSettings(settings), settings);
  const invalid = normalizeSettings({ showGameLogo: "false", launchLogoSize: Infinity });
  assert.equal(invalid.showGameLogo, true);
  assert.equal(invalid.launchLogoSize, 100);
});
