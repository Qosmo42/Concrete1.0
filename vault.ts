import { DatabaseSync } from "node:sqlite";
import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";
import { readFileSync, existsSync, writeFileSync, mkdirSync } from "node:fs";
import { resolve } from "node:path";
import { execFileSync } from "node:child_process";

// Private key material goes over a pipe, never as a command line argument.
function windowsKey(file: string, initial: boolean) {
  if (process.platform !== "win32")
    throw Error("Supply BRIEFREADY_KEY as a 32-byte base64 key.");
  const ps = resolve(
    process.env.SystemRoot || "C:\\Windows",
    "System32/WindowsPowerShell/v1.0/powershell.exe",
  );
  const op = initial ? "Protect" : "Unprotect";
  const cmd =
    "$ErrorActionPreference='Stop'; Add-Type -AssemblyName System.Security; $b=[Convert]::FromBase64String([Console]::In.ReadToEnd()); [Convert]::ToBase64String([Security.Cryptography.ProtectedData]::" +
    op +
    "($b,$null,[Security.Cryptography.DataProtectionScope]::CurrentUser))";
  const key = initial ? randomBytes(32) : readFileSync(file);
  const output = Buffer.from(
    execFileSync(
      ps,
      ["-NoLogo", "-NonInteractive", "-NoProfile", "-Command", cmd],
      { input: key.toString("base64"), windowsHide: true, encoding: "utf8" },
    ).trim(),
    "base64",
  );
  if (initial) writeFileSync(file, output, { flag: "wx", mode: 0o600 });
  return initial ? key : output;
}
export function vault<T>(root: string, initialize: () => T) {
  const dir = resolve(root, ".local");
  mkdirSync(dir, { recursive: true, mode: 0o700 });
  const file = resolve(dir, "projects.db"),
    keyFile = resolve(dir, "vault.dpapi");
  const seed = process.env.BRIEFREADY_KEY;
  if (!seed && !existsSync(keyFile) && existsSync(file))
    throw Error("The database key is missing. Restore it before starting.");
  const key = seed
    ? Buffer.from(seed, "base64")
    : windowsKey(keyFile, !existsSync(keyFile));
  if (key.length !== 32) throw Error("Invalid vault key");
  const db = new DatabaseSync(file);
  db.exec(
    "PRAGMA synchronous=FULL; PRAGMA busy_timeout=3000; CREATE TABLE IF NOT EXISTS vault (id INTEGER PRIMARY KEY, version INTEGER NOT NULL, payload BLOB NOT NULL)",
  );
  const row = db
    .prepare("SELECT version,payload FROM vault WHERE id=1")
    .get() as { version: number; payload: Uint8Array } | undefined;
  let version = row?.version || 0;
  const aad = (v: number) => Buffer.from("briefready/v1/" + v);
  function load(): T {
    if (!row) return initialize();
    const b = Buffer.from(row.payload),
      d = createDecipheriv("aes-256-gcm", key, b.subarray(0, 12));
    d.setAAD(aad(version));
    d.setAuthTag(b.subarray(12, 28));
    return JSON.parse(
      Buffer.concat([d.update(b.subarray(28)), d.final()]).toString("utf8"),
    );
  }
  let current = load();
  function commit(value: T) {
    const iv = randomBytes(12),
      cipher = createCipheriv("aes-256-gcm", key, iv);
    cipher.setAAD(aad(version + 1));
    const encrypted = Buffer.concat([
      cipher.update(JSON.stringify(value), "utf8"),
      cipher.final(),
    ]);
    const blob = Buffer.concat([iv, cipher.getAuthTag(), encrypted]);
    const saved =
      version === 0
        ? db.prepare("INSERT INTO vault VALUES(1,1,?)").run(blob)
        : db
            .prepare(
              "UPDATE vault SET version=version+1,payload=? WHERE id=1 AND version=?",
            )
            .run(blob, version);
    if (saved.changes !== 1)
      throw Error("The vault changed in another process. Restart the server.");
    current = value;
    version++;
  }
  if (!row) commit(current);
  return {
    get data() {
      return current;
    },
    commit,
    close: () => db.close(),
  };
}
