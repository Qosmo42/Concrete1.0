import assert from "node:assert/strict";
import test from "node:test";
import { JSDOM } from "jsdom";
import { resolveRoles } from "../src/theme/discovery";
import { AnonymousTokens, HomeSnapshot } from "../src/theme/homeTransitionDiagnostic";

test("Home capture distinguishes initial artwork from restored selection without retaining IDs", () => {
  const first = "https://fixture.invalid/steam/apps/111111111/library_hero.jpg";
  const second = "https://fixture.invalid/steam/apps/222222222/library_hero.jpg";
  const dom = new JSDOM(`<html data-frosted-fluorite><body>
    <div class="TDMpZDgcBTU- BigArtMode">
      <div class="Ii-H-52Dzjw-"><img id="hero" src="${first}"></div>
      <div class="eOVDqb2TKgI-">
        <div class="fM-KufRuWbQ-" data-appid="111111111"><div class="UkS643S252c-"></div></div>
        <div class="fM-KufRuWbQ- gpfocus" data-appid="222222222"></div>
      </div>
    </div><div class="bXqaBMkoZYQ-"></div></body></html>`);
  const { document: doc } = dom.window;
  const tokens = new AnonymousTokens();
  const sampler = new HomeSnapshot(resolveRoles({}, "11347972"), tokens);
  const before = sampler.read(doc);
  assert.equal(before.cardCount, 2);
  assert.equal(before.active, 1);
  assert.equal(before.firstGame, before.assets[0]?.game);
  assert.equal(before.selectedGame, tokens.game("/library/app/222222222"));
  assert.notEqual(before.firstGame, before.selectedGame);
  doc.querySelector<HTMLImageElement>("#hero")!.src = second;
  const after = sampler.read(doc);
  assert.equal(after.assets[0]?.game, after.selectedGame);
  assert.equal(after.root, before.root);
  assert.notEqual(after.assets[0]?.art, before.assets[0]?.art);
  assert.doesNotMatch(JSON.stringify([before, after]), /111111111|222222222|fixture.invalid/);
  dom.window.close();
});

test("detail capture identifies HLTB modes and measures only through external resize targets", () => {
  const dom =
    new JSDOM(`<div class="aqfOaplliDM-" style="--ff-detail-controls-height:144px;--ff-detail-art-top:40px">
    <div class="tBc3IiNaaho-"><div class="i9KcRmbfbvg-" id="art"></div></div>
    <div id="hltb-for-deck"><div class="hltb-info" id="hltb"></div></div>
    <div class="tDK2Pg6-zpk-"><div class="XzQVNZx-stM-" id="dock"></div></div></div>`);
  const doc = dom.window.document;
  const sampler = new HomeSnapshot(resolveRoles({}, "11347972"), new AnonymousTokens());
  const first = sampler.detail(doc);
  assert.equal(first.state.hltbMode, "default");
  assert.equal(first.state.controlsHeight, 144);
  assert.deepEqual([...first.targets.values()], ["art", "dock", "hltb"]);
  doc.querySelector("#hltb")!.classList.add("hltb-info-clean");
  const clean = sampler.detail(doc);
  assert.equal(clean.state.hltbMode, "clean");
  assert.equal(clean.state.art, first.state.art);
  dom.window.close();
});
