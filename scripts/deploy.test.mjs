import assert from "node:assert/strict";
import test from "node:test";
import { checkTargets } from "./deploy.mjs";

const queue = { url: "https://test-queue.convex.cloud", siteKey: "public" };
const pages = { production_branch: "master", domains: ["bakaraoke.app"] };
const spec = {
  url: queue.url,
  functions: [
    { identifier: "queue.js:request" },
    { identifier: "cloud.js:run" },
  ],
};

test("production deploy refuses a preview, a different domain or the studio", () => {
  assert.doesNotThrow(() => checkTargets(queue, pages, spec));
  for (const wrong of [
    { ...pages, production_branch: "preview" },
    { ...pages, domains: ["preview.bakaraoke.app"] },
  ]) {
    assert.throws(() => checkTargets(queue, wrong, spec), /Pages/);
  }
  for (const wrong of [
    { ...spec, url: "https://studio.convex.cloud" },
    { ...spec, functions: [{ identifier: "studio.js:request" }] },
  ]) {
    assert.throws(() => checkTargets(queue, pages, wrong), /queue/);
  }
});
