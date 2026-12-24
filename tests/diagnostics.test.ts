import assert from "node:assert/strict";
import test from "node:test";
import {
  diagnosticCss,
  LifecycleTrace,
  routeCategory,
  ScriptAttribution,
} from "../src/theme/diagnostics";

test("navigation reports classify paths without retaining identifiers", () => {
  const trace = new LifecycleTrace();
  trace.route("/library/home");
  trace.route("/library/app/123456789");
  trace.route("/library/collection/secret-name/123456789");
  trace.route("/settings/wifi");
  assert.equal(routeCategory("/library/app/123456789"), "game-detail");
  assert.equal(trace.report().lastRoute, "settings");
  assert.doesNotMatch(JSON.stringify(trace.report()), /123456789|secret-name|\/settings\/wifi/);
  assert.deepEqual(
    trace.report().events.map((e) => e.scope),
    ["home", "game-detail", "game-detail", "settings"],
  );
});

test("trace storage remains bounded and records total event counts", () => {
  const trace = new LifecycleTrace();
  for (let i = 0; i < 1000; i++) trace.mark("css-write", "main", i);
  assert.equal(trace.report().counts["css-write"], 1000);
  assert.equal(trace.report().events.length, 160);
  assert.equal(trace.report().events.at(-1)?.count, 999);
});

test("backdrop diagnostic changes only our filter declarations, never default CSS", () => {
  const css =
    "html{backdrop-filter:blur(16px)!important;-webkit-backdrop-filter: blur(16px);color:red}div{filter:drop-shadow(0 0 1px black)}";
  assert.equal(diagnosticCss(css, "normal"), css);
  assert.equal(diagnosticCss(css, "no-palette"), css);
  assert.equal(diagnosticCss(css, "static-css"), css);
  assert.equal(
    diagnosticCss(css, "no-backdrops"),
    "html{backdrop-filter:none!important;-webkit-backdrop-filter: none;color:red}div{filter:drop-shadow(0 0 1px black)}",
  );
});

test("script attribution is bounded, uses anonymous labels, and removes raw source data", () => {
  const sampler = new ScriptAttribution();
  const script = {
    sourceURL: "https://steamloopback.host/steamui/secret-file.js?secret-param=123",
    sourceFunctionName: "secretFunction",
    sourceCharPosition: 42,
    invokerType: "event-listener",
    windowAttribution: "self",
    duration: 230,
    forcedStyleAndLayoutDuration: 18,
    pauseDuration: 3,
  };
  const other = {
    sourceURL: "http://localhost:1337/plugins/Frosted%20Fluorite/dist/index.js",
    duration: 12,
    invokerType: "private invocation",
    windowAttribution: "private window",
  };
  const summary = sampler.summarize([other, script, { duration: 4 }]);
  assert.equal(summary.scriptCount, 3);
  assert.equal(summary.scriptMs, 246);
  assert.equal(summary.scriptPauseMs, 3);
  assert.match(summary.topScripts[0]!, /^steam-ui-path#\d+ \| event-listener \| self \| 230ms/);
  assert.match(summary.topScripts[1]!, /^frosted-fluorite#\d+ \| unknown \| unknown \| 12ms/);
  assert.equal(sampler.summarize([script]).topScripts[0], summary.topScripts[0]);
  assert.equal(sampler.summarize(Array(20).fill(script)).topScripts.length, 4);
  assert.doesNotMatch(JSON.stringify(summary), /secret|http:|https:|private|localhost/);
});
