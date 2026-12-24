import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { startServer } from "../app/server.js";

test("a broken URL gets 400 and the server keeps running", async () => {
  const settingsFile = path.join(
    fs.mkdtempSync(path.join(os.tmpdir(), "loopscope-test-")),
    "settings.json",
  );
  const server = await startServer({ port: 0, settingsFile });
  try {
    const base = `http://127.0.0.1:${server.port}`;

    const bad = await fetch(`${base}/%E0%A4%A`);
    assert.equal(bad.status, 400);

    const doubleSlash = await fetch(`${base}//`);
    assert.equal(doubleSlash.status, 400);

    const after = await fetch(`${base}/api/effects`);
    assert.equal(after.status, 200);

    const traversal = await fetch(`${base}/..%2fpackage.json`);
    assert.equal(traversal.status, 404);
  } finally {
    server.close();
  }
});
