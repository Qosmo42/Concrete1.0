import fs from "node:fs";
import path from "node:path";
import { execFileSync, spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
const project = fileURLToPath(new URL("../", import.meta.url));
const tasks = {
  size: "Fix file size formatting. Return an em dash (—) for NaN and ±Infinity. Clamp integer dp values to 0 through 6 decimal places. Preserve SI and IEC units, negative signs and the existing byte format. Export the function from the shared utilities module.",
  email:
    "Update the shared email validator. Trim surrounding whitespace, reject leading, trailing or consecutive dots in the local part, and reject leading or trailing hyphens in any domain label. Reject consecutive dots in the domain. Preserve plus addressing, subdomains and the public API.",
  overflow:
    "Fix the React hook that detects text truncation. Keep the horizontal check and detect vertical overflow as well. Equal dimensions should not count as truncation. Handle missing ResizeObserver or MutationObserver gracefully, use whichever observers are available and disconnect them on unmount. Keep the public API unchanged.",
};
const [source, output, task, arm] = process.argv.slice(2);
if (
  !source ||
  !output ||
  !Object.hasOwn(tasks, task) ||
  !["plain", "mcp"].includes(arm)
)
  throw Error("Expected source output size|email|overflow plain|mcp");
const out = path.resolve(output);
const folder = path.join(out, task + "-" + arm);
const cwd = path.join(folder, "ui");
fs.mkdirSync(out, { recursive: true, mode: 0o700 });
fs.mkdirSync(folder, { mode: 0o700 });
fs.mkdirSync(cwd);
const revision = execFileSync("git", ["-C", source, "rev-parse", "HEAD"], {
  encoding: "utf8",
}).trim();
const snapshot = execFileSync("git", ["-C", source, "archive", revision], {
  maxBuffer: 100 * 1024 * 1024,
});
execFileSync("tar", ["-xf", "-"], { input: snapshot, cwd });
const prompt =
  tasks[task] +
  " Work only on source files in this copy. If the codeatlas MCP server is available, start with its context tool in hybrid mode. Otherwise use ordinary search. Keep changes minimal. Do not install dependencies, access the network, create test files or commit. An external harness will run checks. Finish with a short list of changed files.";
const model = process.env.AB_MODEL || "gpt-6-astra";
const args = [
  "exec",
  "--ephemeral",
  "--ignore-user-config",
  "--skip-git-repo-check",
  "--json",
  "--sandbox",
  "workspace-write",
  "-m",
  model,
  "-c",
  'model_reasoning_effort="low"',
];
if (arm === "mcp") {
  const config = JSON.parse(
    execFileSync("codex", ["mcp", "get", "codeatlas", "--json"], {
      cwd: project,
      encoding: "utf8",
    }),
  );
  const t = config.transport;
  if (
    !config.enabled ||
    t.type !== "stdio" ||
    t.args[0] !== path.join(project, "dist/cli.js")
  )
    throw Error("Unexpected CodeAtlas configuration");
  const env = { ...t.env, CODEATLAS_CACHE_BASE: path.join(folder, "cache") };
  const envToml = Object.entries(env)
    .map(([k, v]) => k + "=" + JSON.stringify(v))
    .join(",");
  args.push(
    "-c",
    "mcp_servers.codeatlas={command=" +
      JSON.stringify(t.command) +
      ",args=" +
      JSON.stringify(t.args) +
      ",env={" +
      envToml +
      '},required=true,tools={context={approval_mode="approve"},search={approval_mode="approve"},dependencies={approval_mode="approve"},impact={approval_mode="approve"},map={approval_mode="approve"}}}',
  );
}
const log = path.join(folder, "events.jsonl");
const result = spawnSync("codex", [...args, prompt], {
  cwd,
  stdio: [
    "ignore",
    fs.openSync(log, "wx", 0o600),
    fs.openSync(path.join(folder, "stderr"), "wx", 0o600),
  ],
  timeout: 300000,
});
const events = fs
  .readFileSync(log, "utf8")
  .trim()
  .split("\n")
  .filter(Boolean)
  .map((line) => JSON.parse(line));
const usage = events.find((e) => e.type === "turn.completed")?.usage;
const items = events
  .filter((e) => e.type === "item.completed")
  .map((e) => e.item);
const tools = items
  .filter((i) => i.type === "mcp_tool_call")
  .map((i) => ({
    server: i.server,
    tool: i.tool,
    mode: i.arguments?.mode,
    status: i.status,
    error: !!(i.error || i.result?.isError),
  }));
const report = {
  task,
  arm,
  revision,
  model,
  status: result.status,
  usage,
  tools,
  commands: items.filter((i) => i.type === "command_execution").length,
};
fs.writeFileSync(
  path.join(folder, "usage.json"),
  JSON.stringify(report, null, 2),
);
console.log(report);
if (
  !usage ||
  result.status !== 0 ||
  tools.some((t) => t.server !== "codeatlas") ||
  (arm === "mcp") !== tools.some((t) => !t.error && t.status === "completed")
) {
  console.error(
    result.error?.message,
    events.filter((e) => e.type === "error" || e.type === "turn.failed").at(-1)
      ?.message,
  );
  process.exitCode = 1;
}
