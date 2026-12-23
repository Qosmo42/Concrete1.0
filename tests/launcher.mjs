import { spawn } from "node:child_process";
import { once } from "node:events";
import { createServer } from "node:http";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { mkdtempSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { randomBytes } from "node:crypto";
import assert from "node:assert/strict";
const server = fileURLToPath(new URL("../release/server.mjs", import.meta.url));
const dir = mkdtempSync(join(tmpdir(), "brief-launch-"));
const key = randomBytes(32).toString("base64");
const processes = new Set();
function run(port, script = server, root = dir) {
  const p = spawn(process.execPath, [script], {
    windowsHide: true,
    env: {
      ...process.env,
      BRIEFREADY_KEY: key,
      BRIEFREADY_DATA: root,
      PORT: String(port),
      GROQ_API_KEY: "",
    },
    stdio: ["ignore", "pipe", "pipe"],
  });
  processes.add(p);
  let out = "";
  const result = new Promise((resolve, reject) => {
    const timer = setTimeout(
      () => reject(Error("Launch timed out " + out)),
      20000,
    );
    const finish = (fun, v) => {
      clearTimeout(timer);
      fun(v);
    };
    p.stderr.on("data", (chunk) => {
      out += chunk;
    });
    p.stdout.on("data", (chunk) => {
      out += chunk;
      const match = out.match(
        /(already )?running at (http:\/\/127\.0\.0\.1:\d+)/,
      );
      if (match)
        finish(resolve, { p, existing: !!match[1], url: match[2], out });
    });
    p.once("exit", (code) => {
      processes.delete(p);
      finish(reject, Error("Unexpected exit " + code + " " + out));
    });
    p.once("error", (e) => finish(reject, e));
  });
  return result;
}
async function stop(p) {
  if (p.exitCode !== null || p.signalCode !== null) return;
  const exit = once(p, "exit");
  p.kill();
  await exit;
}
async function verifyDuplicate(result, url) {
  assert.equal(result.existing, true);
  assert.equal(result.url, url);
  if (result.p.exitCode === null)
    await once(result.p, "exit", { signal: AbortSignal.timeout(4000) });
  assert.equal(result.p.exitCode, 0);
}
const other = createServer((req, res) => res.end("Another local app"));
try {
  other.listen(0, "127.0.0.1");
  await once(other, "listening");
  const port = other.address().port;
  const base = "http://127.0.0.1:" + port;
  const firstTwo = await Promise.all([run(port), run(port)]);
  const first = firstTwo.find((r) => !r.existing),
    second = firstTwo.find((r) => r.existing);
  assert(first && second);
  assert.notEqual(first.url, base);
  assert.match(first.out, /busy/);
  assert.equal(await (await fetch(base)).text(), "Another local app");
  assert.match(
    await (await fetch(first.url)).text(),
    /BriefReady . Project workspace/,
  );
  await verifyDuplicate(second, first.url);
  console.log("PASS concurrent launches and occupied port", first.url);
  const before = readFileSync(join(dir, ".local", "projects.db"));
  other.close();
  await once(other, "close");
  await verifyDuplicate(await run(port), first.url);
  assert.deepEqual(readFileSync(join(dir, ".local", "projects.db")), before);
  console.log(
    "PASS reuse after preferred port becomes available, saved database unchanged",
  );
  await stop(first.p);
  const restarted = await run(port);
  assert.equal(restarted.url, base);
  await verifyDuplicate(await run(port), base);
  await stop(restarted.p);
  console.log(
    "PASS standard port, duplicate launch and automatic lock release",
  );
  if (process.argv[2]) {
    const legacy = await run(
      port,
      process.argv[2],
      mkdtempSync(join(tmpdir(), "brief-legacy-")),
    );
    await verifyDuplicate(await run(port), legacy.url);
    await stop(legacy.p);
    console.log("PASS previous release detection");
  }
  if (process.argv[3]) {
    const local = await run(+process.argv[3]);
    console.log(local.out.trim());
    if (!local.existing) {
      assert.match(
        await (await fetch(local.url)).text(),
        /BriefReady . Project workspace/,
      );
      await verifyDuplicate(await run(+process.argv[3]), local.url);
      await stop(local.p);
    }
  }
} finally {
  if (other.listening) other.close();
  for (const p of processes) await stop(p);
}
