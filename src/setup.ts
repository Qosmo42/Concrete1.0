import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import { fileURLToPath } from "node:url";

const agents = ["codex", "claude", "cursor"] as const;
type Agent = (typeof agents)[number];
const start = "<!-- codeatlas:start -->";
const end = "<!-- codeatlas:end -->";
const joinMarker = "<!-- codeatlas:join -->";
const emptyMarker = "<!-- codeatlas:empty -->";
const rule = ".cursor/rules/codeatlas.mdc";
const header =
  "---\ndescription: CodeAtlas project search\nalwaysApply: true\n---\n";
const cli = fileURLToPath(new URL("./cli.js", import.meta.url));

function executable(name: string) {
  return (process.env.PATH ?? "").split(path.delimiter).some((dir) => {
    if (!dir) return false;
    try {
      fs.accessSync(path.join(dir, name), fs.constants.X_OK);
      return true;
    } catch {
      return false;
    }
  });
}

// Refuse symlinks at every project-relative component before touching a file.
function read(root: string, file: string) {
  let current = root;
  for (const part of file.split("/")) {
    current = path.join(current, part);
    const info = fs.lstatSync(current, { throwIfNoEntry: false });
    if (!info) return undefined;
    if (
      info.isSymbolicLink() ||
      (current === path.join(root, file) ? !info.isFile() : !info.isDirectory())
    )
      throw Error("Unsafe setup path: " + file);
  }
  return fs.readFileSync(current, "utf8");
}

function patch(
  file: string,
  old: string | undefined,
  command: string,
  remove: boolean,
) {
  const nl = old?.includes("\r\n") ? "\r\n" : "\n";
  const block = [
    start,
    "For cross-file changes, start with `" +
      command +
      ' edit "<short task>" --auto-daemon` at the project root. Replace the placeholder. Use the returned source ranges directly and read only missing lines. For a known single-file edit, skip this step. Fall back to normal search if needed.',
    end,
  ].join(nl);
  const prefix = header.replaceAll("\n", nl);
  if (old === undefined)
    return remove ? undefined : (file === rule ? prefix : "") + block + nl;
  const a = old.indexOf(start),
    b = old.indexOf(end);
  if (a < 0 && b < 0) {
    if (remove) return old;
    if (file === rule && old.length)
      throw Error("Existing Cursor rule is unmanaged: " + file);
    if (!old)
      return (file === rule ? prefix : "") + emptyMarker + nl + block + nl;
    return old + (old.endsWith("\n") ? "" : nl + joinMarker + nl) + block + nl;
  }
  if (
    a < 0 ||
    b < a ||
    a !== old.lastIndexOf(start) ||
    b !== old.lastIndexOf(end)
  )
    throw Error("Check CodeAtlas markers in " + file);
  const before = old.slice(0, a);
  const after = old.slice(b + end.length);
  if (!remove) return before + block + after;
  const wasEmpty = before.endsWith(emptyMarker + nl);
  const joined = before.endsWith(nl + joinMarker + nl);
  const head = wasEmpty
    ? before.slice(0, -(emptyMarker + nl).length)
    : joined
      ? before.slice(0, -(nl + joinMarker + nl).length)
      : before;
  const rest = head + after.replace(/^\r?\n/, "");
  if (rest === "" || (file === rule && rest === prefix))
    return wasEmpty ? "" : undefined;
  return rest;
}

export function setup(
  dir: string,
  opts: { agents?: string; dryRun?: boolean; remove?: boolean },
) {
  const root = fs.realpathSync(dir);
  if (root === os.homedir() || root === path.parse(root).root)
    throw Error("Choose a project directory");
  const exists = (p: string) => fs.existsSync(path.join(root, p));
  const requested = opts.agents?.split(",").map((a) => a.trim());
  if (
    requested &&
    requested.some((a) => a !== "all" && !agents.includes(a as Agent))
  )
    throw Error("Choose codex, claude, cursor or all");
  const selected = agents.filter((a) =>
    requested
      ? requested.includes("all") || requested.includes(a)
      : opts.remove ||
        executable(a) ||
        exists("." + a) ||
        fs.existsSync(path.join(os.homedir(), "." + a)) ||
        (a === "codex" &&
          (exists("AGENTS.md") || exists("AGENTS.override.md"))) ||
        (a === "claude" && exists("CLAUDE.md")) ||
        (a === "cursor" && fs.existsSync("/Applications/Cursor.app")),
  );
  if (!selected.length)
    return "No agents detected. Use codeatlas setup --agents all or specify codex,claude,cursor.";
  const local = "node_modules/@internet-kid/codeatlas/dist/cli.js";
  const command = exists(local)
    ? "node " + local
    : path.join(root, "dist/cli.js") === cli
      ? "node dist/cli.js"
      : "codeatlas";
  const files = selected.flatMap((a) => {
    if (a === "cursor") return [rule];
    if (a === "claude") return ["CLAUDE.md"];
    const override = "AGENTS.override.md";
    const primary = "AGENTS.md";
    if (opts.remove) return [primary, override];
    const active = read(root, override)?.trim() ? override : primary;
    return [active];
  });
  const changes = files.map((file) => {
    const old = read(root, file);
    return { file, old, next: patch(file, old, command, !!opts.remove) };
  });
  const output: string[] = [];
  if (!opts.remove && command === "codeatlas" && !executable(command))
    output.push(
      "CodeAtlas must be installed locally or on the agent PATH. Rerun setup after installing locally.",
    );
  for (const { file, old, next } of changes) {
    if (old === next) {
      if (old !== undefined) output.push("Unchanged " + file);
      continue;
    }
    const action =
      next === undefined ? "Delete" : old === undefined ? "Create" : "Update";
    output.push(
      (opts.dryRun ? "Would " + action.toLowerCase() : action) + " " + file,
    );
    if (opts.dryRun) {
      if (next !== undefined) output.push(next);
      continue;
    }
    const target = path.join(root, file);
    if (next === undefined) fs.unlinkSync(target);
    else {
      fs.mkdirSync(path.dirname(target), { recursive: true });
      const tmp = target + ".codeatlas-" + process.pid;
      fs.writeFileSync(tmp, next, {
        flag: "wx",
        mode: old === undefined ? 0o644 : fs.statSync(target).mode,
      });
      try {
        fs.renameSync(tmp, target);
      } finally {
        fs.rmSync(tmp, { force: true });
      }
    }
  }
  if (!opts.remove)
    output.push(
      "Use a fresh agent session. Keep .codeatlas/ out of version control.",
    );
  return output.join("\n") || "No CodeAtlas instructions to remove.";
}
