#!/usr/bin/env node
import { Command, Option } from "commander";
import { loadAddon } from "./addons.js";
import type { CodeAtlas } from "./index.js";

import path from "node:path";
import fs from "node:fs";
import os from "node:os";
import { createHash } from "node:crypto";

const program = new Command()
  .name("codeatlas")
  .version("0.5.1")
  .addHelpText(
    "after",
    '\nQuick start: codeatlas "describe a change" [--tokens 1500]\nNo init needed. Use --pick 2 to inspect an alternative.',
  )
  .description("Search JS/TS projects and extract code within a token budget")
  .option("--root <dir>", "project directory", process.cwd());
let core: typeof CodeAtlas;
program.hook("preAction", async (_, cmd) => {
  if (
    !["models", "setup"].includes(cmd.name()) &&
    !(cmd.name() === "edit" && (cmd.opts().daemon || cmd.opts().autoDaemon))
  )
    core = (await import("./index.js")).CodeAtlas;
});
const open = () => core.open({ root: program.opts().root });
const print = (value: unknown) => console.log(JSON.stringify(value, null, 2));
program
  .command("setup")
  .description("Connect detected coding agents using project instructions")
  .option("--agents <list>", "comma-separated codex,claude,cursor or all")
  .option("--dry-run", "preview changes without writing")
  .option("--remove", "remove managed instructions")
  .action(async (opts) => {
    const { setup } = await import("./setup.js");
    console.log(setup(program.opts().root, opts));
  });
for (const cmd of ["init", "update"])
  program
    .command(cmd)
    .description("Refresh .codeatlas index")
    .action(() => {
      print({ files: open().map().length });
    });
program
  .command("map")
  .description("List exports and local imports")
  .action(() => print(open().map()));
const modeOption = () =>
  new Option("--mode <mode>", "query interpretation")
    .choices(["auto", "symbol", "task", "semantic", "hybrid"])
    .default("auto");
program
  .command("brief <query...>", { isDefault: true })
  .description("Describe a task or name a symbol (default command)")
  .addOption(modeOption())
  .option("--tokens <count>", "total cl100k_base budget", Number, 1500)
  .option("--depth <count>", "dependency depth", Number, 1)
  .option("--pick <number>", "select a ranked file", Number, 1)
  .addOption(
    new Option("--intent <kind>", "override task routing").choices([
      "lookup",
      "fix",
      "refactor",
    ]),
  )
  .option("--compact", "omit confident lookup hints")
  .option(
    "--session <id>",
    "skip unchanged ranges from previous fix or refactor requests",
  )
  .action(async (words, opts) => {
    const answer = await open().brief({
      query: words.join(" "),
      mode: opts.mode,
      depth: opts.depth,
      maxTokens: opts.tokens,
      pick: opts.pick,
      intent: opts.intent,
      session: opts.session,
      compact: opts.compact,
    });
    process.stdout.write(answer);
  });
program
  .command("edit <query...>")
  .description(
    "Collect definitions, callers and likely companion files for a change",
  )
  .option(
    "--tokens <count>",
    "fixed cl100k_base budget (default: adaptive up to 900)",
    Number,
  )
  .option("--pick <number>", "select a ranked file", Number, 1)
  .option("--session <id>", "omit previously returned lines")
  .addOption(
    new Option(
      "--auto-daemon",
      "reuse or start a local daemon with standalone fallback",
    ).conflicts("daemon"),
  )
  .option("--daemon", "use the local CodeAtlas daemon")
  .action(async (words, opts) => {
    const options = {
      query: words.join(" "),
      maxTokens: opts.tokens,
      pick: opts.pick,
      session:
        opts.session ??
        (opts.autoDaemon && process.env.CODEX_THREAD_ID
          ? "codex:" + process.env.CODEX_THREAD_ID
          : undefined),
    };
    const result = opts.autoDaemon
      ? await (
          await import("./daemon.js")
        ).automatic(program.opts().root, options)
      : opts.daemon
        ? await (
            await import("./daemon.js")
          ).request(program.opts().root, options)
        : await open().edit(options);
    process.stdout.write(result);
  });
program
  .command("daemon")
  .description("Serve local edit requests until stopped")
  .option(
    "--idle <seconds>",
    "stop after inactivity (zero keeps running)",
    Number,
    0,
  )
  .action(async (opts) => {
    (await import("./daemon.js")).serve(open(), opts.idle);
  });
program
  .command("search <query>")
  .description("Rank files and symbols by name or task")
  .addOption(modeOption())
  .action(async (q, opts) => {
    const atlas = open();
    print(
      opts.mode === "semantic" || opts.mode === "hybrid"
        ? (await atlas.searchSemantic(q, opts.mode))
            .slice(0, 20)
            .map((row) => ({ ...row, hits: row.hits.slice(0, 5) }))
        : atlas.search(q, opts.mode),
    );
  });
program
  .command("dependencies <file>")
  .description("Trace imports by distance")
  .option("--depth <count>", "maximum import distance", Number)
  .action((file, opts) => print(open().dependencies(file, opts.depth)));
program
  .command("refs <file> <symbol>")
  .option("--line <number>", "declaration line", Number)
  .description("Find TypeScript references, including aliases")
  .action((file, symbol, opts) =>
    print(open().references(file, symbol, opts.line)),
  );
program
  .command("changes [base]")
  .description(
    "List changed symbols and transitive importers against Git HEAD or another commit",
  )
  .action((base) => print(open().changes(base)));
program
  .command("impact <file>")
  .description("Find transitive importers")
  .action((f) => print(open().impact(f)));
program
  .command("context <query>")
  .description("Print focused source with paths and line numbers")
  .addOption(modeOption())
  .option("--depth <count>", "symbol dependency depth", Number, 1)
  .option("--tokens <count>", "cl100k_base budget", "4000")
  .option("--no-adaptive", "keep separate snippets and truncate from the start")
  .action(async (query, options) => {
    const atlas = open();
    const args = {
      query,
      mode: options.mode,
      depth: options.depth,
      maxTokens: Number(options.tokens),
      adaptive: options.adaptive,
    };
    process.stdout.write(
      options.mode === "semantic" || options.mode === "hybrid"
        ? await atlas.getSemanticContext(args)
        : atlas.getContext(args),
    );
  });
program
  .command("watch")
  .description("Refresh the index after edits")
  .action(async () => {
    const { excluded } = await import("./parser.js");
    const { watch } = await import("chokidar");
    const atlas = open();
    const watcher = watch(atlas.root, {
      ignoreInitial: true,
      followSymlinks: false,
      ignored: (p) =>
        path
          .relative(atlas.root, p)
          .split(path.sep)
          .some((part) => excluded.includes(part)),
    });
    let timer: NodeJS.Timeout;
    function refresh() {
      clearTimeout(timer);
      timer = setTimeout(() => {
        try {
          print({ files: atlas.update() });
        } catch (err) {
          console.error(err);
        }
      }, 150);
    }
    watcher.on("ready", refresh).on("all", refresh);
  });
program
  .command("models")
  .description("Download E5 weights for the optional embeddings package")
  .action(async () => {
    const { downloadModel } = await loadAddon("embeddings");
    await downloadModel();
  });
program
  .command("mcp")
  .description("Start the optional MCP server on stdio")
  .action(async () => {
    const { serve } = await loadAddon("mcp");
    // Codex starts stdio servers in the active workspace. Never index a
    // default home directory just because the client discovers tools.
    await serve(() => {
      const root = fs.realpathSync(program.opts().root);
      if (
        root === path.parse(root).root ||
        root === fs.realpathSync(os.homedir())
      )
        throw Error("Open a project directory before using CodeAtlas");
      const base = process.env.CODEATLAS_CACHE_BASE;
      const cacheDir = base
        ? path.join(base, createHash("sha256").update(root).digest("hex"))
        : undefined;
      return core.open({ root, cacheDir });
    });
  });
try {
  if (process.argv.length === 2) program.help();
  await program.parseAsync();
} catch (err) {
  console.error(err instanceof Error ? err.message : err);
  process.exitCode = 1;
}
