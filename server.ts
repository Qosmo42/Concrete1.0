import { DatabaseSync } from "node:sqlite";
import { mkdirSync, writeFileSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { spawn } from "node:child_process";
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { createWorkspace } from "./access";
import {
  generateKeyPair,
  exportJWK,
  CompactEncrypt,
  compactDecrypt,
  base64url,
} from "jose";
const pair = await generateKeyPair("RSA-OAEP-256");
const jwk = await exportJWK(pair.publicKey);
const page = await readFile(
  new URL("./public/index.html", import.meta.url),
  "utf8",
);
const preferred = Number(process.env.PORT || 4178);
const root =
  process.env.BRIEFREADY_DATA || fileURLToPath(new URL("../", import.meta.url));
const local = resolve(root, ".local");
const endpoint = resolve(local, "endpoint.json");
const allowedHosts = new Set<string>();
let store: ReturnType<typeof createWorkspace>;
let lease: DatabaseSync | undefined;
const address = (port: number) => "http://127.0.0.1:" + port + "/";
function showDashboard(port: number, existing = false) {
  const url = address(port);
  console.log(
    (existing
      ? "BriefReady is already running at "
      : "BriefReady running at ") + url,
  );
  if (!existing)
    console.log("Keep this window open. Press Ctrl+C to stop BriefReady.");
  if (process.argv.includes("--open") && process.platform === "win32") {
    spawn("cmd.exe", ["/d", "/c", "start", "", url], {
      windowsHide: true,
      stdio: "ignore",
    }).on("error", () =>
      console.log("Open the address above in your browser."),
    );
  }
}
async function publicKey(port: number) {
  const res = await fetch(address(port) + "api/key", {
    redirect: "error",
    signal: AbortSignal.timeout(1500),
  });
  if (
    !res.ok ||
    !res.headers.get("content-type")?.startsWith("application/json")
  )
    return;
  const key = await res.json();
  if (key?.kty === "RSA" && typeof key.n === "string" && key.n.length > 200)
    return key.n;
}
// This separate SQLite transaction is an OS-released, per-workspace lock.
// A second launcher never opens the vault while another process owns it.
async function claim() {
  mkdirSync(local, { recursive: true });
  const handle = new DatabaseSync(resolve(local, "launcher.db"));
  lease = handle;
  const until = Date.now() + 12000;
  do {
    try {
      handle.exec("BEGIN IMMEDIATE");
      return true;
    } catch (e) {
      if ((e as { errcode?: number }).errcode !== 5) throw e;
    }
    try {
      const info = JSON.parse(readFileSync(endpoint, "utf8"));
      if (
        Number.isInteger(info.port) &&
        info.port > 0 &&
        info.port <= 65535 &&
        typeof info.n === "string" &&
        info.n === (await publicKey(info.port))
      ) {
        handle.close();
        lease = undefined;
        showDashboard(info.port, true);
        return false;
      }
    } catch {
      /* The first launch may still be opening the vault. */
    }
    await delay(200);
  } while (Date.now() < until);
  throw Error(
    "The original BriefReady window is still starting or unresponsive. Check that window and try again.",
  );
}
function stopWithError(message: string) {
  console.error(message);
  process.exitCode = 1;
  if (app.listening) app.close();
  lease?.close();
  lease = undefined;
}

const app = createServer(async (req, res) => {
  const path = req.url?.split("?")[0] || "/";
  res.setHeader("Cache-Control", "no-store");
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("Referrer-Policy", "no-referrer");
  res.setHeader(
    "Content-Security-Policy",
    "default-src 'self'; img-src 'self' data:; style-src 'self' 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'; object-src 'none'; form-action 'self'",
  );
  const json = (code: number, payload: unknown = {}) => {
    res.setHeader("Content-Type", "application/json");
    res.statusCode = code;
    res.end(JSON.stringify(payload));
  };
  const host = req.headers.host || "";
  if (!allowedHosts.has(host)) return json(403);
  if (path.startsWith("/api/")) {
    if (
      req.headers["sec-fetch-site"] === "cross-site" ||
      (req.headers.origin && req.headers.origin !== "http://" + host)
    )
      return json(403);

    if (path === "/api/key" && req.method === "GET") return json(200, jwk);
    if (path !== "/api/data") return json(404);
    if (req.method !== "POST") return json(405);
    if (req.headers["content-type"] !== "application/jose") return json(415);
    let decoded;
    try {
      let n = 0;
      const parts: Buffer[] = [];
      for await (const part of req) {
        n += part.length;
        if (n > 5000000) return json(413);
        parts.push(part);
      }
      const { plaintext } = await compactDecrypt(
        Buffer.concat(parts),
        pair.privateKey,
        {
          keyManagementAlgorithms: ["RSA-OAEP-256"],
          contentEncryptionAlgorithms: ["A256GCM"],
        },
      );
      decoded = JSON.parse(new TextDecoder().decode(plaintext));
      if (
        typeof decoded.replyKey !== "string" ||
        base64url.decode(decoded.replyKey).length !== 32
      )
        return json(400);
    } catch {
      return json(400);
    }
    try {
      const { code, data } = await store.handle(decoded.action, decoded.body);
      const result = await new CompactEncrypt(
        Buffer.from(JSON.stringify(data ?? {})),
      )
        .setProtectedHeader({ alg: "dir", enc: "A256GCM" })
        .encrypt(base64url.decode(decoded.replyKey));
      res.statusCode = code;
      res.setHeader("Content-Type", "application/jose");
      res.end(result);
    } catch {
      return json(500);
    }
    return;
  }
  const file = path === "/" ? "/index.html" : path;
  if (file !== "/index.html" && !page.includes('"' + file + '"'))
    return json(404);
  if (!/^\/(?:index\.html|assets\/[\w.-]+\.(?:js|css|svg))$/.test(file))
    return json(404);
  try {
    const data = await readFile(new URL("./public" + file, import.meta.url));
    res.setHeader(
      "Content-Type",
      file.endsWith("js")
        ? "text/javascript"
        : file.endsWith("css")
          ? "text/css"
          : file.endsWith("svg")
            ? "image/svg+xml"
            : "text/html; charset=utf-8",
    );
    res.end(data);
  } catch {
    json(404);
  }
});

// The previous release has no launcher lock. Recognize its local API and
// confirm the project page and script can actually be loaded after updates.
async function legacy(port: number) {
  try {
    const key = await publicKey(port);
    if (!key) return false;
    const get = (path: string) =>
      fetch(address(port) + path, {
        redirect: "error",
        signal: AbortSignal.timeout(1500),
      });
    const home = await get("");
    if (!home.ok || (await home.text()) !== page) return false;
    const script = page.match(/src="\/(assets\/[\w.-]+\.js)"/)?.[1];
    if (!script) return false;
    const file = await get(script);
    const ok =
      file.ok && file.headers.get("content-type")?.includes("javascript");
    await file.body?.cancel();
    if (!ok) throw Error("stale");
    return true;
  } catch (e) {
    if (e instanceof Error && e.message === "stale") throw e;
    return false;
  }
}
let fallback = false;
app.on("error", async (error: NodeJS.ErrnoException) => {
  if (error.code !== "EADDRINUSE" || fallback) {
    stopWithError(
      "BriefReady could not open its local server (" +
        (error.code || "unknown error") +
        ").",
    );
    return;
  }
  try {
    if (await legacy(preferred)) {
      lease?.close();
      lease = undefined;
      showDashboard(preferred, true);
      return;
    }
  } catch {
    stopWithError(
      "An older BriefReady window is still running. Press Ctrl+C in that window, then open Start-BriefReady.cmd again. Your saved projects are preserved.",
    );
    return;
  }
  fallback = true;
  console.log(
    "Port " + preferred + " is busy. Selecting an available local port.",
  );
  app.listen(0, "127.0.0.1");
});
app.once("listening", () => {
  const bound = app.address();
  if (!bound || typeof bound === "string")
    return stopWithError("No local port was assigned.");
  const { port } = bound;
  allowedHosts.add("localhost:" + port);
  allowedHosts.add("127.0.0.1:" + port);
  try {
    store = createWorkspace(root);
    writeFileSync(endpoint, JSON.stringify({ port, n: jwk.n }), {
      mode: 0o600,
    });
    showDashboard(port);
  } catch {
    stopWithError(
      "BriefReady could not open saved projects. Check the Windows user and folder permissions. Keep the .local folder intact.",
    );
  }
});
try {
  if (!Number.isInteger(preferred) || preferred < 1 || preferred > 65535)
    throw Error("Use a port number from 1 to 65535.");
  if (await claim()) app.listen(preferred, "127.0.0.1");
} catch (error) {
  stopWithError(
    error instanceof Error ? error.message : "Could not start BriefReady.",
  );
}
