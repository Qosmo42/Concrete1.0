import { exchange, findWorker, listenFiles } from "./mailbox.js";
import fs from "node:fs";
import net from "node:net";
import path from "node:path";
import { createHash } from "node:crypto";
import type { CodeAtlas } from "./index.js";

function address(root: string) {
  const base = fs.realpathSync(root);
  if (process.platform === "win32")
    return (
      "\\\\.\\pipe\\codeatlas-" +
      createHash("sha256").update(base).digest("hex")
    );
  const dir = path.join(base, ".codeatlas");
  const stat = fs.lstatSync(dir);
  if (
    !stat.isDirectory() ||
    stat.uid !== process.getuid!() ||
    stat.mode & 0o022
  )
    throw Error("Use a private .codeatlas directory");
  const socket = path.join(dir, "edit.sock");
  if (Buffer.byteLength(socket) > 102)
    throw Error("Project path too long for a local socket");
  return socket;
}
function decode(data: string, channel: string): string {
  const response = JSON.parse(data);
  if (response.error) throw new QueryError(response.error);
  if (typeof response.answer !== "string")
    throw Error("Invalid daemon response");
  if (process.env.CODEATLAS_TRACE)
    console.error(
      "codeatlas-transport=daemon channel=" +
        channel +
        " worker=" +
        response.worker +
        " sequence=" +
        response.sequence,
    );
  return response.answer;
}
export async function request(
  root: string,
  options: Parameters<CodeAtlas["edit"]>[0],
) {
  const name = address(root);
  if (process.platform !== "win32") {
    const worker = findWorker(root);
    if (worker)
      return decode(await exchange(worker, JSON.stringify(options)), "files");
    const stat = fs.lstatSync(name);
    if (!stat.isSocket() || stat.uid !== process.getuid!())
      throw Error("Unsafe daemon socket");
  }
  return new Promise<string>((resolve, reject) => {
    const client = net.connect(name, () =>
      client.write(JSON.stringify(options) + "\n"),
    );
    client.setTimeout(30000, () => client.destroy(Error("Daemon timed out")));
    let data = "";
    client
      .setEncoding("utf8")
      .on("data", (s) => (data += s))
      .on("error", reject)
      .on("end", () => {
        try {
          resolve(decode(data, "socket"));
        } catch (err) {
          reject(err);
        }
      });
  });
}
export function serve(atlas: CodeAtlas, idle = 0, initial?: string) {
  if (!Number.isSafeInteger(idle) || idle < 0 || idle > 2147483)
    throw Error("Invalid idle timeout");
  let timer: NodeJS.Timeout;
  function reset() {
    clearTimeout(timer);
    if (idle) timer = setTimeout(() => server.close(), idle * 1000).unref();
  }
  const name = address(atlas.root);
  let sequence = 0;
  async function handle(body: string, fresh = false) {
    try {
      const { query, pick, maxTokens, session } = JSON.parse(body);
      if (
        typeof query !== "string" ||
        (session !== undefined && typeof session !== "string")
      )
        throw Error("Invalid request");
      if (!fresh) atlas.update();
      const answer = await atlas.edit({ query, pick, maxTokens, session });
      return JSON.stringify({
        answer,
        worker: process.pid,
        sequence: ++sequence,
      });
    } catch (error) {
      return JSON.stringify({ error: String(error) });
    }
  }
  async function ready(code?: string) {
    if (initial !== undefined && process.send) {
      const response = await handle(initial, true);
      if (process.connected) process.send({ response, code });
    } else if (process.send)
      process.send(code ? { ready: true, code } : "ready");
    else
      console.log(
        code
          ? "CodeAtlas ready (files, listen " + code + ")"
          : "CodeAtlas ready",
      );
  }
  const server = net.createServer((socket) => {
    reset();
    let data = "",
      started = false;
    socket.on("error", () => socket.destroy());
    socket.setTimeout(30000, () => socket.destroy());
    socket.setEncoding("utf8").on("data", async (chunk) => {
      if (started) return;
      data += chunk;
      if (data.length > 32768) return socket.destroy();
      if (!data.includes("\n")) return;
      started = true;
      socket.end(await handle(data));
    });
  });
  server.on("error", (error) => {
    const code = (error as NodeJS.ErrnoException).code;
    if (
      process.platform !== "win32" &&
      (code === "EPERM" || code === "EACCES")
    ) {
      listenFiles(atlas.root, idle, handle);
      void ready(code);
      return;
    }
    console.error(error.message);
    process.exitCode = 1;
  });
  server.listen(name, () => {
    if (process.platform !== "win32") fs.chmodSync(name, 0o600);
    reset();
    void ready();
    for (const signal of ["SIGINT", "SIGTERM"])
      process.once(signal, () => server.close());
  });
}

import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";

function launch(root: string, body: string) {
  return new Promise<{ response: string; code?: string } | undefined>(
    (resolve) => {
      const child = spawn(
        process.execPath,
        [fileURLToPath(new URL("./worker.js", import.meta.url))],
        {
          detached: true,
          stdio: ["ignore", "ignore", "ignore", "ipc"],
          cwd: root,
          env: {
            PATH: process.env.PATH,
            HOME: process.env.HOME,
            SystemRoot: process.env.SystemRoot,
          },
        },
      );
      const timer = setTimeout(() => {
        child.kill();
        finish();
      }, 30000);
      function finish(reply?: { response: string; code?: string }) {
        clearTimeout(timer);
        if (child.connected) child.disconnect();
        child.unref();
        resolve(reply);
      }
      child.once("error", () => finish());
      child.once("exit", () => finish());
      child.once("message", finish);
      child.send(body);
    },
  );
}
export async function automatic(
  root: string,
  options: Parameters<CodeAtlas["edit"]>[0],
) {
  const fallback = async () => {
    if (process.env.CODEATLAS_TRACE) console.error("codeatlas-transport=local");
    const { CodeAtlas } = await import("./index.js");
    return CodeAtlas.open({ root }).edit(options);
  };
  if (process.env.CODEATLAS_DAEMON === "0") return fallback();
  const run = async () => {
    const result = await request(root, options);

    return result;
  };
  try {
    root = fs.realpathSync(root);
    fs.mkdirSync(path.join(root, ".codeatlas"), {
      recursive: true,
      mode: 0o700,
    });
    const name = address(root);
    const old =
      process.platform === "win32"
        ? undefined
        : fs.lstatSync(name, { throwIfNoEntry: false });
    try {
      return await run();
    } catch (error) {
      const code = (error as NodeJS.ErrnoException).code;
      if (
        code === "ECONNREFUSED" &&
        old?.isSocket() &&
        old.uid === process.getuid!()
      ) {
        const current = fs.lstatSync(name, { throwIfNoEntry: false });
        if (current?.ino === old.ino && current.ctimeMs === old.ctimeMs)
          fs.unlinkSync(name);
      } else if (code !== "ENOENT" && code !== "EPERM" && code !== "EACCES")
        throw error;
    }
    // Another simultaneous request may have won the bind.
    const first = await launch(root, JSON.stringify(options));
    if (first) {
      if (process.env.CODEATLAS_TRACE && first.code)
        console.error("codeatlas-listen=" + first.code);
      return decode(first.response, first.code ? "files" : "socket");
    }
    return await run();
  } catch (error) {
    if (error instanceof QueryError) throw error;
    if (process.env.CODEATLAS_TRACE)
      console.error("codeatlas-unavailable=" + String(error));
    return fallback();
  }
}
class QueryError extends Error {}
