import type ts from "typescript";
import { compiler } from "./compiler.js";
import path from "node:path";
import fs from "node:fs";
import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";

type Source = {
  file: string;
  hash: string;
  targets: Record<string, string>;
  symbols: { line: number; end: number; name: string; kind: string }[];
};
export type Intent = "lookup" | "fix" | "refactor";
export function intentOf(query: string): Intent {
  if (
    /\b(refactor\w*|migrat\w*|rename\w*|consumers?|callers?|usages?|references?|across|centraliz\w*|all uses|shared|extract\w*)\b|рефактор|переимен|вызов|потребител|использу|миграц|вынес|во всех/iu.test(
      query,
    )
  )
    return "refactor";
  if (
    /\b(fix\w*|bug\w*|fail\w*|broken|incorrect|crash\w*|regression)\b|исправ|ошиб|сломан|падает/iu.test(
      query,
    )
  )
    return "fix";
  return "lookup";
}

export function checkedSource(root: string, entry: Source) {
  const name = path.join(root, entry.file);
  if (fs.realpathSync(name) !== name)
    throw Error("Path changed, refresh index");
  const content = fs.readFileSync(name, "utf8");
  if (createHash("sha256").update(content).digest("hex") !== entry.hash)
    throw Error("Source changed, refresh index");
  return content;
}

// Resolve only modules already accepted by the project index. No TS plugins,
// external packages or files excluded from indexing are read by this host.
export function navigation(root: string, entries: Source[]) {
  const ts = compiler();
  // TypeScript can return forward slashes even for native Windows paths.
  const keyOf = (file: string) => path.resolve(root, file);
  const files = new Map(entries.map((e) => [path.join(root, e.file), e]));
  const snapshots = new Map<string, ts.IScriptSnapshot>();
  function snapshot(filename: string) {
    const key = keyOf(filename);
    const entry = files.get(key);
    if (!entry) return;
    let s = snapshots.get(key);
    if (!s) {
      s = ts.ScriptSnapshot.fromString(checkedSource(root, entry));
      snapshots.set(key, s);
    }
    return s;
  }
  const host: ts.LanguageServiceHost = {
    getCompilationSettings: () => ({
      target: ts.ScriptTarget.ESNext,
      module: ts.ModuleKind.ESNext,
      jsx: ts.JsxEmit.Preserve,
      allowJs: true,
      checkJs: true,
      noLib: true,
      types: [],
    }),
    getScriptFileNames: () => [...files.keys()],
    getScriptVersion: (f) => files.get(keyOf(f))?.hash ?? "",
    getScriptSnapshot: snapshot,
    getCurrentDirectory: () => root,
    getDefaultLibFileName: () => "",
    fileExists: (f) => files.has(keyOf(f)),
    readFile: (f) => {
      const s = snapshot(f);
      return s?.getText(0, s.getLength());
    },
    resolveModuleNames: (names, from) =>
      names.map((spec) => {
        const local = files.get(keyOf(from))?.targets[spec];
        return typeof local === "string"
          ? { resolvedFileName: path.join(root, local) }
          : undefined;
      }),
  };
  const service = ts.createLanguageService(host);
  return {
    dispose: () => service.dispose(),
    update(next: Source[]) {
      // The caller resets the service on module graph changes.
      for (const entry of next) {
        const name = path.join(root, entry.file);
        if (files.get(name)?.hash !== entry.hash) snapshots.delete(name);
        files.set(name, entry);
      }
    },
    references(file: string, name: string, line: number) {
      const filename = path.join(root, file);
      const source = service.getProgram()?.getSourceFile(filename);
      if (!source) return [];
      let pos: number | undefined;
      function visit(n: ts.Node) {
        if (pos !== undefined) return;
        if (
          ts.isIdentifier(n) &&
          n.text === name &&
          (n.parent as ts.NamedDeclaration).name === n &&
          source!.getLineAndCharacterOfPosition(
            (ts.isVariableDeclaration(n.parent)
              ? n.parent.parent.parent
              : n.parent
            ).getStart(source),
          ).line +
            1 ===
            line
        )
          pos = n.getStart(source);
        else ts.forEachChild(n, visit);
      }
      visit(source);
      if (pos === undefined) return [];
      const locations = service.getReferencesAtPosition(filename, pos) ?? [];
      const result = new Map<
        string,
        { file: string; line: number; kind: "import" | "use" | "export" }
      >();
      for (const ref of locations) {
        const refPath = keyOf(ref.fileName);
        const entry = files.get(refPath);
        const ast = service.getProgram()?.getSourceFile(ref.fileName);
        if (
          !entry ||
          !ast ||
          (refPath === filename && ref.textSpan.start === pos)
        )
          continue;
        const row =
          ast.getLineAndCharacterOfPosition(ref.textSpan.start).line + 1;
        const statement = ast.statements.find(
          (s) => s.pos <= ref.textSpan.start && ref.textSpan.start < s.end,
        );
        const kind =
          statement && ts.isImportDeclaration(statement)
            ? "import"
            : statement && ts.isExportDeclaration(statement)
              ? "export"
              : "use";
        result.set(entry.file + ":" + row, {
          file: entry.file,
          line: row,
          kind,
        });
      }
      return [...result.values()];
    },
  };
}

export function changed(root: string, entries: Source[], base: string) {
  const git = (...args: string[]) =>
    execFileSync("git", args, {
      cwd: root,
      encoding: "utf8",
      maxBuffer: 32 * 1024 * 1024,
    });
  const revision = git(
    "rev-parse",
    "--verify",
    "--end-of-options",
    base + "^{commit}",
  ).trim();
  const paths = new Set([
    ...git(
      "diff",
      "--relative",
      "--no-renames",
      "--name-only",
      "-z",
      revision,
      "--",
      ".",
    ).split("\0"),
    ...git("ls-files", "--others", "--exclude-standard", "-z", "--", ".").split(
      "\0",
    ),
  ]);
  const byPath = new Map(entries.map((e) => [e.file, e]));
  return [...paths]
    .filter((file) => file && /\.[cm]?[jt]sx?$/i.test(file))
    .flatMap((file) => {
      const entry = byPath.get(file);
      if (!entry && fs.existsSync(path.join(root, file))) return [];
      const patch = git(
        "--literal-pathspecs",
        "diff",
        "--no-ext-diff",
        "--no-textconv",
        "-U0",
        revision,
        "--",
        file,
      );
      const ranges = [
        ...patch.matchAll(/^@@ -\d+(?:,\d+)? \+(\d+)(?:,(\d+))? @@/gm),
      ].map((m) => ({ line: Math.max(1, +m[1]), length: Number(m[2] ?? 1) }));
      const symbols =
        entry?.symbols
          .filter(
            (s) =>
              !ranges.length ||
              ranges.some(
                (r) =>
                  s.line <= r.line + Math.max(1, r.length) - 1 &&
                  s.end >= r.line,
              ),
          )
          .map((s) => s.name) ?? [];
      const affected = new Set([file]);
      for (const name of affected)
        for (const e of entries)
          if (Object.values(e.targets).includes(name)) affected.add(e.file);
      affected.delete(file);
      return [
        { file, deleted: !entry, ranges, symbols, importers: [...affected] },
      ];
    });
}
