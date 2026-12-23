import fs from "node:fs";
import path from "node:path";
import { randomUUID } from "node:crypto";
import { setTimeout as wait } from "node:timers/promises";

// A worker owns one private inbox. Clients never supply paths to the worker.
const inboxPattern = /^ipc-[a-f0-9-]{36}$/;
const jobPattern = /^[a-f0-9-]{36}\.in$/;
function privateDirectory(dir: string) {
  const stat = fs.lstatSync(dir, { throwIfNoEntry: false });
  return (
    !!stat &&
    stat.isDirectory() &&
    stat.uid === process.getuid!() &&
    (stat.mode & 0o077) === 0
  );
}
function active(dir: string) {
  if (!privateDirectory(dir)) return false;
  const ready = fs.lstatSync(path.join(dir, "ready"), {
    throwIfNoEntry: false,
  });
  return ready?.isFile() && Date.now() - ready.mtimeMs < 4000;
}
export function findWorker(root: string) {
  const base = path.join(root, ".codeatlas");
  return fs
    .readdirSync(base)
    .filter((n) => inboxPattern.test(n))
    .sort()
    .map((n) => path.join(base, n))
    .find(active);
}
function publish(file: string, data: string) {
  const tmp = file + "." + randomUUID();
  fs.writeFileSync(tmp, data, { flag: "wx", mode: 0o600 });
  try {
    fs.renameSync(tmp, file);
  } finally {
    fs.rmSync(tmp, { force: true });
  }
}
function read(file: string, limit: number) {
  const fd = fs.openSync(
    file,
    fs.constants.O_RDONLY | fs.constants.O_NOFOLLOW | fs.constants.O_NONBLOCK,
  );
  try {
    const stat = fs.fstatSync(fd);
    if (
      !stat.isFile() ||
      stat.nlink !== 1 ||
      stat.uid !== process.getuid!() ||
      stat.size > limit
    )
      throw Error("Invalid IPC file");
    return fs.readFileSync(fd, "utf8");
  } finally {
    fs.closeSync(fd);
  }
}
export async function exchange(dir: string, body: string) {
  if (!active(dir) || Buffer.byteLength(body) > 32768)
    throw Error("Mailbox unavailable");
  const prefix = path.join(dir, randomUUID());
  const input = prefix + ".in",
    output = prefix + ".out";
  publish(input, body);
  const deadline = Date.now() + 30000;
  try {
    while (Date.now() < deadline) {
      await wait(10);
      if (!privateDirectory(dir)) break;
      if (fs.existsSync(output)) return read(output, 16 * 1024 * 1024);
      if (!active(dir)) break;
    }
    throw Error("Mailbox worker unavailable");
  } finally {
    if (privateDirectory(dir))
      for (const file of [input, output]) fs.rmSync(file, { force: true });
  }
}
export function listenFiles(
  root: string,
  idle: number,
  handle: (body: string) => Promise<string>,
) {
  const base = path.join(root, ".codeatlas");
  if (findWorker(root)) return;
  const dir = path.join(base, "ipc-" + randomUUID());
  fs.mkdirSync(dir, { mode: 0o700 });
  const ready = path.join(dir, "ready");
  fs.writeFileSync(ready, "", { flag: "wx", mode: 0o600 });
  let last = Date.now(),
    beat = last,
    busy = false;
  async function poll() {
    if (busy) return;
    busy = true;
    try {
      if (!privateDirectory(dir)) return stop();
      const now = Date.now();
      if (now - beat >= 1000) {
        const fd = fs.openSync(
          ready,
          fs.constants.O_RDONLY |
            fs.constants.O_NOFOLLOW |
            fs.constants.O_NONBLOCK,
        );
        try {
          fs.futimesSync(fd, new Date(), new Date());
        } finally {
          fs.closeSync(fd);
        }
        beat = now;
      }
      for (const name of fs.readdirSync(dir)) {
        if (!jobPattern.test(name)) continue;
        const file = path.join(dir, name);
        try {
          const answer = await handle(read(file, 32768));
          if (fs.existsSync(file)) publish(file.slice(0, -3) + ".out", answer);
          last = Date.now();
        } catch {
          /* A client can disappear while its request is pending. */
        } finally {
          fs.rmSync(file, { force: true });
        }
      }
      if (idle && Date.now() - last >= idle * 1000) stop();
    } catch {
      stop();
    } finally {
      busy = false;
    }
  }
  // Directory watches may be unavailable in the same sandbox as the socket.
  const timer = setInterval(poll, 25);
  function stop() {
    clearInterval(timer);
    if (privateDirectory(dir)) fs.rmSync(dir, { recursive: true, force: true });
  }
  for (const signal of ["SIGINT", "SIGTERM"]) process.once(signal, stop);
}
