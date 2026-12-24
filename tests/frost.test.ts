import assert from "node:assert/strict";
import test from "node:test";
import { JSDOM } from "jsdom";
import { normalizeSettings } from "../src/settings";
import { VERIFIED_STAMP } from "../src/theme/currentBuild";
import { resolveRoles } from "../src/theme/discovery";
import { diagnosticCss } from "../src/theme/diagnostics";
import { contentFrostCss } from "../src/theme/frost";
import { nativeCss } from "../src/theme/styles";

const settings = normalizeSettings({});
const roles = resolveRoles({}, VERIFIED_STAMP);

test("content frost uses exactly the verified no-backdrops CSS baseline", () => {
  const normal = nativeCss(settings, roles);
  const baseline = diagnosticCss(normal, "content-frost");
  assert.equal(baseline, diagnosticCss(normal, "no-backdrops"));
  assert.doesNotMatch(baseline, /backdrop-filter:\s*blur\(/);
  assert.match(contentFrostCss(settings, roles), /filter:blur\(var\(--ff-blur\)\) saturate/);
  assert.doesNotMatch(
    contentFrostCss(settings, roles),
    /backdrop-filter|will-change|transition|animation/,
  );
});

test("content frost targets only verified routed main content while an overlay is visible", () => {
  const css = contentFrostCss(settings, roles);
  const selector = css.split("{filter:")[0]!.trim();
  const doc = new JSDOM(`<html data-frosted-fluorite data-ff-window="main"><body>
    <div id="Main" class="hb8I9nrUVgQ-"><div id="page" class="TDMpZDgcBTU-"></div></div>
    <div id="scrim" class="_85W1mzCisHc- halRySDxfH4-"></div>
    <div id="menu" class="cTzdmBsj0u8-"></div>
    <div id="modal" class="FullModalOverlay GamepadMode">
      <div id="modal-layer" class="ModalOverlayContent"><div class="DialogContent GenericConfirmDialog"></div></div>
    </div>
  </body></html>`).window.document;
  const selected = () => Array.from(doc.querySelectorAll(selector), (node) => node.id);
  const scrim = doc.getElementById("scrim")!;
  const main = doc.getElementById("Main")!;
  const page = doc.getElementById("page")!;
  const layer = doc.getElementById("modal-layer")!;
  assert.deepEqual(selected(), []);
  scrim.classList.add("qvzarh029jY-");
  assert.deepEqual(selected(), ["Main"]);
  page.className = "shMQ9aPAAXY-";
  assert.deepEqual(selected(), ["Main"]);
  page.className = "g6lu19dQygE-";
  assert.deepEqual(selected(), ["Main"]);
  page.className = "unrecognized";
  assert.deepEqual(selected(), []);
  page.className = "TDMpZDgcBTU-";
  main.append(scrim);
  assert.deepEqual(selected(), []);
  doc.body.append(scrim);
  scrim.classList.remove("qvzarh029jY-");
  assert.deepEqual(selected(), []);
  layer.classList.add("active");
  assert.deepEqual(selected(), ["Main"]);
  const settingsPage = doc.createElement("div");
  settingsPage.className = "mORFK1ZCuIg-";
  layer.append(settingsPage);
  assert.deepEqual(selected(), []);
  settingsPage.remove();
  layer.classList.remove("active");
  assert.deepEqual(selected(), []);
  const context = doc.createElement("div");
  context.className = "BasicUIContextMenu";
  doc.body.append(context);
  assert.deepEqual(selected(), ["Main"]);
  main.append(context);
  assert.deepEqual(selected(), []);
  doc.body.append(context);
  doc.documentElement.setAttribute("data-ff-window", "qam");
  assert.deepEqual(selected(), []);
  doc.documentElement.setAttribute("data-ff-window", "main");
  doc.documentElement.removeAttribute("data-frosted-fluorite");
  assert.deepEqual(selected(), []);
  doc.defaultView!.close();
});

test("content frost respects reduced effects, zero blur, disabled overlays and unknown host roles", () => {
  for (const overrides of [
    { reducedEffects: true },
    { blur: 0 },
    { enabled: false },
    { menus: false, qam: false },
  ]) {
    assert.equal(contentFrostCss(normalizeSettings(overrides), roles), "");
  }
  assert.equal(contentFrostCss(settings, resolveRoles({}, "unknown")), "");
});
