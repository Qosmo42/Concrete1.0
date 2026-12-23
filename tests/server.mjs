import { spawn } from "node:child_process";
import { once } from "node:events";
import { fileURLToPath } from "node:url";
import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import assert from "node:assert/strict";
import { request } from "../src/transport.ts";
const dir = mkdtempSync(join(tmpdir(), "brief-test-"));
const port = 16000 + Math.floor(Math.random() * 20000);
const base = "http://127.0.0.1:" + port;
const fetchLocal = globalThis.fetch;
const secret = "Studio Peacock";
globalThis.fetch = async (path, options) => {
  const res = await fetchLocal(base + path, options);
  if (path === "/api/data") {
    assert(!options.body.includes(secret));
    assert.equal(res.headers.get("content-type"), "application/jose");
    assert(!(await res.clone().text()).includes(secret));
  }
  return res;
};
async function test(fn) {
  const server = spawn(
    process.execPath,
    [fileURLToPath(new URL("../release/server.mjs", import.meta.url))],
    {
      windowsHide: true,
      env: {
        ...process.env,
        PORT: String(port),
        BRIEFREADY_DATA: dir,
        GROQ_API_KEY: "",
      },
      stdio: ["ignore", "pipe", "inherit"],
    },
  );
  try {
    await Promise.race([
      once(server.stdout, "data"),
      once(server, "exit").then(() => {
        throw Error("Server exited early");
      }),
    ]);
    await fn();
  } finally {
    if (server.exitCode === null) {
      server.kill();
      await once(server, "exit");
    }
  }
}
let id;
await test(async () => {
  assert.equal((await fetch("/")).status, 200);
  for (const path of [
    "/api/login",
    "/api/workspace",
    "/.local/projects.db",
    "/Logins.txt",
    "/assets/old.js",
  ])
    assert.equal((await fetch(path)).status, 404);
  assert.equal(
    (await fetch("/api/key", { headers: { Origin: "https://example.org" } }))
      .status,
    403,
  );
  assert.equal(
    (await fetchLocal(base + "/api/data", { method: "POST", body: "plain" }))
      .status,
    415,
  );
  const [sample] = await (await request("list")).json();
  const { project } = await (await request("open", sample)).json();
  const result = await (
    await request("create", { client: secret, value: project })
  ).json();
  id = result.id;
  assert(id);
  const change = {
    id,
    revision: 1,
    value: project,
    completed: true,
    event: { action: "Reply", detail: "Peacock reply" },
  };
  assert.equal((await request("save", change)).status, 200);
  assert.equal((await request("save", change)).status, 409);
});
const bytes = readFileSync(join(dir, ".local", "projects.db"));
for (const term of [secret, "Peacock reply", "bakery"])
  assert(!bytes.includes(term));
await test(async () => {
  const records = await (await request("history", { id })).json();
  assert.equal(records.length, 2);
  assert.equal(records[0].detail, "Peacock reply");
  assert.equal((await (await request("open", { id })).json()).completed, true);
});
console.log(
  "PASS · encrypted API, restricted file access, revision conflict and restart recovery",
);
