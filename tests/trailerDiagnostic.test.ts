import assert from "node:assert/strict";
import test from "node:test";
import { JSDOM } from "jsdom";
import { artworkScore, inspectTrailer } from "../src/theme/trailerDiagnostic";
import { resolveRoles } from "../src/theme/discovery";
import { VERIFIED_STAMP } from "../src/theme/currentBuild";

test("artwork selection rejects an otherwise valid hero when geometry moves it away from top", () => {
  const w = new JSDOM("").window;
  const rect = (top: number, height = 500) => new w.DOMRect(0, top, 1280, height);
  const score = (top: number, height?: number) =>
    artworkScore(rect(top, height), [1280, 720], "DIV", "native", "library_hero");
  assert.ok(score(0).score > 0);
  assert.equal(score(440).rejected, "score");
  assert.equal(score(0, 100).rejected, "rect");
});

test("trailer capture compares route and asset IDs without retaining either", () => {
  const { window } = new JSDOM(
    '<div class="i9KcRmbfbvg-"><div class="_1SO3fzpXZMg-"><img src="https://fixture.invalid/steam/apps/123456789/library_hero.jpg"></div></div><div><img src="https://fixture.invalid/steam/apps/987654321/library_hero.jpg"></div>',
    { url: "https://steamloopback.host/library/app/123456789" },
  );
  const art = window.document.querySelector("._1SO3fzpXZMg-")!;
  art.getBoundingClientRect = () => new window.DOMRect(0, 0, 1000, 500);
  Object.defineProperty(window, "__trailerHeroRuntime", {
    value: {
      currentTarget: art,
      currentAppId: 123456789,
      status: "Searching trailer for App 123456789",
      currentPreviewUrl: "https://private.invalid/token",
      version: "1.7.3.1",
      playbackForeground: true,
    },
  });
  const report = inspectTrailer(window.document, resolveRoles({}, VERIFIED_STAMP))!;
  assert.equal(report.route, "game-detail");
  assert.equal(report.assets.matching, 1);
  assert.equal(report.assets.accepted, 1);
  assert.equal(report.assets.candidates[0]?.role, "detailArtImage");
  assert.equal(report.assets.candidates[0]?.selected, true);
  assert.equal(report.runtime?.status, "search/loading");
  assert.doesNotMatch(
    JSON.stringify(report),
    /123456789|987654321|fixture.invalid|private.invalid/,
  );
});

test("captured logo geometry rejects playback but full hero-sized parent passes", () => {
  const w = new JSDOM("").window;
  const asset = "https://fixture.invalid/steam/apps/12345/library_logo.png";
  const score = (x: number, y: number, width: number, height: number) =>
    artworkScore(new w.DOMRect(x, y, width, height), [1500, 844], "DIV", "hNHwGI-JZlg-", asset);
  assert.deepEqual(score(45, 448, 450, 169), { score: 0, rejected: "rect" });
  assert.ok(score(26, 16, 724, 348).score > 0);
  assert.ok(score(0, 0, 1500, 685).score > 0);
  assert.equal(score(0, 0, 1500, 685).rejected, null);
});
