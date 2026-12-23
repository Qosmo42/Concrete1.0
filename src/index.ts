import { behaviorPlan } from "./behavior.js";
import { viewFiles, planViews } from "./views.js";
import { companions, useRanges } from "./edit.js";
import {
  changed,
  checkedSource,
  intentOf,
  navigation,
  type Intent,
} from "./navigation.js";
import { loadAddon } from "./addons.js";
type VectorMode = "semantic" | "hybrid";
import { conceptsFor, terms as queryTerms, taskSearch } from "./task.js";
import fs from "node:fs";
import path from "node:path";
import { createHash, randomUUID } from "node:crypto";
import { DatabaseSync } from "node:sqlite";
import { parse, files, resolver } from "./parser.js";
import { Tiktoken } from "js-tiktoken/lite";
import encoding from "js-tiktoken/ranks/cl100k_base";

type Entry = ReturnType<typeof parse> & {
  file: string;
  hash: string;
  stamp: string;
  targets: Record<string, string>;
  dependencies: string[];
};
const digest = (text: string) =>
  createHash("sha256").update(text).digest("hex");
type SearchMode = "auto" | "task" | "symbol";
function isTask(query: string, mode: SearchMode) {
  return mode === "task" || (mode === "auto" && /\s/u.test(query.trim()));
}
const schemaVersion = "v8";
function stampOf(name: string) {
  const stat = fs.statSync(name, { bigint: true, throwIfNoEntry: false });
  if (!stat) return "";
  return [stat.dev, stat.ino, stat.size, stat.mtimeNs, stat.ctimeNs].join(":");
}
let encoder: Tiktoken | undefined;

export class CodeAtlas {
  private resolutionChecks?: [string, string][];
  private service?: ReturnType<typeof navigation>;
  private entries: Entry[] = [];
  private stats = { files: 0, read: 0, parsed: 0, removed: 0 };
  get updateStats() {
    return { ...this.stats };
  }
  private constructor(
    readonly root: string,
    private readonly cacheDir: string,
  ) {}
  static open({
    root = process.cwd(),
    cacheDir = path.join(root, ".codeatlas"),
  } = {}) {
    const atlas = new CodeAtlas(fs.realpathSync(root), path.resolve(cacheDir));
    atlas.update();
    return atlas;
  }
  update() {
    const dir = this.cacheDir;
    fs.mkdirSync(dir, { recursive: true });
    if (fs.lstatSync(dir).isSymbolicLink())
      throw Error("Unsafe index directory");
    const names = files(this.root);

    const outputs = [
      "project-map.json",
      "dependencies.json",
      "symbols.json",
      "architecture.md",
      "index.db",
    ];
    const complete = () =>
      outputs.every((name) => fs.existsSync(path.join(dir, name)));
    const valid = (checks: [string, string][]) =>
      checks.every(([file, stamp]) => stampOf(file) === stamp);
    if (
      this.resolutionChecks &&
      names.length === this.entries.length &&
      complete() &&
      names.every(
        (name, i) =>
          name === this.entries[i].file &&
          schemaVersion + ":" + stampOf(path.join(this.root, name)) ===
            this.entries[i].stamp,
      ) &&
      valid(this.resolutionChecks)
    ) {
      this.stats = { files: names.length, read: 0, parsed: 0, removed: 0 };
      return names.length;
    }
    const db = new DatabaseSync(path.join(dir, "index.db"));
    try {
      db.exec(
        "PRAGMA busy_timeout=5000; CREATE TABLE IF NOT EXISTS entries(file TEXT PRIMARY KEY, data TEXT NOT NULL); BEGIN IMMEDIATE",
      );
      const previous = new Map(
        db
          .prepare("SELECT data FROM entries")
          .all()
          .map((row) => {
            const e = JSON.parse(String(row.data)) as Entry;
            return [e.file, e];
          }),
      );
      db.exec(
        "CREATE TABLE IF NOT EXISTS resolution(id INTEGER PRIMARY KEY, data TEXT NOT NULL)",
      );
      const memo = db.prepare("SELECT data FROM resolution WHERE id=1").get();
      const last =
        memo &&
        (JSON.parse(String(memo.data)) as {
          root: string;
          probes: [string, string][];
        });
      const reuse =
        last?.root === this.root &&
        names.length === previous.size &&
        names.every((name) =>
          previous.get(name)?.stamp?.startsWith(schemaVersion + ":"),
        ) &&
        valid(last.probes);
      const probes = new Set<string>();
      let resolve: ReturnType<typeof resolver> | undefined;
      let checks = last?.probes;
      const save = db.prepare("INSERT OR REPLACE INTO entries VALUES (?,?)");
      const stats = { files: names.length, read: 0, parsed: 0, removed: 0 };
      let changed = false;
      const next = names.map((file) => {
        const filename = path.join(this.root, file);
        const stat = fs.lstatSync(filename, { bigint: true });
        if (!stat.isFile()) throw Error("Path changed, refresh index");
        const stamp = [
          schemaVersion,
          stat.dev,
          stat.ino,
          stat.size,
          stat.mtimeNs,
          stat.ctimeNs,
        ].join(":");
        const old = previous.get(file);
        previous.delete(file);
        let parsed: ReturnType<typeof parse>;
        let hash = old?.hash ?? "";
        if (old?.forwards && old.stamp === stamp) parsed = old;
        else {
          const source = fs.readFileSync(filename, "utf8");
          stats.read++;
          hash = digest(source);
          if (
            !old?.forwards ||
            !old.stamp?.startsWith(schemaVersion + ":") ||
            old.hash !== hash
          ) {
            stats.parsed++;
            parsed = parse(file, source);
          } else parsed = old;
        }

        const targets =
          reuse && old && old === parsed
            ? old.targets
            : (resolve ??= resolver(this.root, names, probes))(
                file,
                parsed.imports,
              );
        const dependencies = [
          ...new Set<string>(Object.values(targets)),
        ].sort();
        const entry: Entry = {
          ...parsed,
          file,
          hash,
          stamp,
          targets,
          dependencies,
        };
        if (
          !old ||
          old.stamp !== stamp ||
          JSON.stringify(old.targets) !== JSON.stringify(targets)
        ) {
          changed = true;
          save.run(file, JSON.stringify(entry));
        }
        return entry;
      });
      const remove = db.prepare("DELETE FROM entries WHERE file=?");
      for (const file of previous.keys()) remove.run(file);
      if (resolve || !reuse) {
        if (reuse) for (const [file] of last!.probes) probes.add(file);
        checks = [...probes].map((file) => [file, stampOf(file)]);
        const data = { root: this.root, probes: checks };
        db.prepare("INSERT OR REPLACE INTO resolution VALUES(1,?)").run(
          JSON.stringify(data),
        );
      }
      db.exec("COMMIT");
      this.resolutionChecks = checks;
      if (
        previous.size ||
        this.entries.length !== next.length ||
        this.entries.some(
          (e, i) =>
            e.file !== next[i].file ||
            JSON.stringify(e.targets) !== JSON.stringify(next[i].targets),
        )
      ) {
        this.service?.dispose();
        this.service = undefined;
      } else this.service?.update(next);
      this.entries = next;
      this.stats = { ...stats, removed: previous.size };
      if (!changed && !previous.size && complete()) return next.length;
      const write = (name: string, value: unknown) => {
        const tmp = path.join(dir, randomUUID() + ".tmp");
        fs.writeFileSync(
          tmp,
          typeof value === "string"
            ? value
            : JSON.stringify(value, null, 2) + "\n",
        );
        fs.renameSync(tmp, path.join(dir, name));
      };
      write("project-map.json", this.map());
      write(
        "dependencies.json",
        Object.fromEntries(next.map((e) => [e.file, e.dependencies])),
      );
      write(
        "symbols.json",
        Object.fromEntries(next.map((e) => [e.file, e.symbols])),
      );
      write(
        "architecture.md",
        [
          "# CodeAtlas",
          "",
          ...next.map(
            (e) => "- " + e.file + " → " + (e.dependencies.join(", ") || "—"),
          ),
          "",
        ].join("\n"),
      );
      return next.length;
    } finally {
      db.close();
    }
  }
  map() {
    return this.entries.map(({ file, exports, dependencies }) => ({
      file,
      exports,
      dependencies,
    }));
  }
  private fileKey(file: string) {
    const key = path
      .relative(this.root, path.resolve(this.root, file))
      .split(path.sep)
      .join("/");
    if (!this.entries.some((e) => e.file === key))
      throw Error("File not indexed: " + file);
    return key;
  }
  dependencies(file: string, depth = Infinity) {
    if (depth !== Infinity && (!Number.isSafeInteger(depth) || depth < 0))
      throw Error("Invalid depth");
    const graph = new Map(this.entries.map((e) => [e.file, e.dependencies]));
    const queue = [{ file: this.fileKey(file), depth: 0 }];
    const seen = new Set([queue[0].file]);
    for (const node of queue) {
      if (node.depth >= depth) break;
      for (const dep of graph.get(node.file) ?? []) {
        if (seen.has(dep)) continue;
        seen.add(dep);
        queue.push({ file: dep, depth: node.depth + 1 });
      }
    }
    return queue.slice(1);
  }
  impact(file: string) {
    const key = this.fileKey(file);
    const reverse = new Map<string, string[]>();
    for (const e of this.entries)
      for (const dep of e.dependencies) {
        if (!reverse.has(dep)) reverse.set(dep, []);
        reverse.get(dep)!.push(e.file);
      }
    const seen = new Set([key]);
    for (const name of seen)
      for (const parent of reverse.get(name) ?? []) seen.add(parent);
    return [...seen].slice(1);
  }
  search(query: string, mode: SearchMode = "auto") {
    const terms = [...new Set(query.toLowerCase().match(/[\p{L}\p{N}_$]+/gu))];
    if (!terms.length) throw Error("Empty query");
    if (isTask(query, mode)) return taskSearch(this.entries, query);
    const score = (s: string) =>
      terms.reduce(
        (sum, t) =>
          sum +
          (s.toLowerCase() === t ? 5 : s.toLowerCase().includes(t) ? 1 : 0),
        0,
      );
    return this.entries
      .map((e) => {
        const hits = e.symbols
          .filter((s) => s.kind !== "nested")
          .map((s) => ({
            name: s.name,
            line: s.line,
            end: s.end,
            score: score(s.name),
          }))
          .filter((s) => s.score)
          .sort((a, b) => b.score - a.score);
        return {
          file: e.file,
          score:
            3 * (hits[0]?.score ?? 0) +
            2 * score(e.file) +
            score(e.exports.join(" ")) +
            score(e.imports.join(" ")),
          hits,
        };
      })
      .filter((r) => r.score)
      .sort((a, b) => b.score - a.score);
  }
  private vectorStats = {
    queryTokens: 0,
    passageTokens: 0,
    embedded: 0,
    cached: 0,
  };
  get embeddingStats() {
    return { ...this.vectorStats };
  }
  async searchSemantic(query: string, mode: VectorMode = "hybrid") {
    const snapshot = this.entries;
    const stats = { queryTokens: 0, passageTokens: 0, embedded: 0, cached: 0 };
    const { rank } = await loadAddon("embeddings");
    const rows: ReturnType<CodeAtlas["search"]> = await rank(
      snapshot,
      query,
      this.cacheDir,
      stats,
    );
    this.vectorStats = stats;
    if (this.entries !== snapshot)
      throw Error("Index changed during retrieval, retry");
    return mode === "hybrid" ? taskSearch(snapshot, query, rows) : rows;
  }
  async getSemanticContext({
    query,
    mode = "hybrid",
    ...options
  }: {
    query: string;
    mode?: VectorMode;
    depth?: number;
    maxTokens?: number;
    adaptive?: boolean;
  }) {
    const rows = await this.searchSemantic(query, mode);
    return this.renderContext({ query, ...options, mode: "task" }, rows);
  }
  getContext(options: {
    query: string;
    mode?: SearchMode;
    depth?: number;
    maxTokens?: number;
    adaptive?: boolean;
  }) {
    return this.renderContext(options);
  }
  references(file: string, name: string, line?: number) {
    const key = this.fileKey(file);
    const matches = this.entries
      .find((e) => e.file === key)!
      .symbols.filter(
        (s) => s.name === name && (line === undefined || s.line === line),
      );
    if (matches.length !== 1)
      throw Error("Expected one declaration. Check symbol and line.");
    return (this.service ??= navigation(this.root, this.entries)).references(
      key,
      name,
      matches[0].line,
    );
  }
  changes(base = "HEAD") {
    return changed(this.root, this.entries, base);
  }
  edit(options: {
    query: string;
    maxTokens?: number;
    pick?: number;
    session?: string;
    mode?: SearchMode | VectorMode;
  }) {
    return this.brief({ ...options, intent: "refactor", editing: true });
  }
  async brief({
    query,
    mode = "auto",
    maxTokens: requestedTokens,
    depth = 1,
    pick = 1,
    intent = intentOf(query),
    session,
    compact = false,
    editing = false,
  }: {
    query: string;
    mode?: SearchMode | VectorMode;
    maxTokens?: number;
    depth?: number;
    pick?: number;
    intent?: Intent;
    session?: string;
    compact?: boolean;
    editing?: boolean;
  }): Promise<string> {
    const adaptive = editing && requestedTokens === undefined;
    let maxTokens = requestedTokens ?? (editing ? 900 : 1500);
    if (!Number.isSafeInteger(maxTokens) || maxTokens < 1)
      throw Error("Expected positive token budget");
    if (!Number.isSafeInteger(pick) || pick < 1)
      throw Error("Expected positive candidate number");
    if (!Number.isSafeInteger(depth) || depth < 0) throw Error("Invalid depth");
    const tokenizer = (encoder ??= new Tiktoken(encoding));
    const count = (text: string) => tokenizer.encode(text, [], []).length;
    const message = (text: string) => (count(text) <= maxTokens ? text : "");
    // A literal indexed path can contain spaces or start with "./".
    if (mode === "auto") {
      const relative = path
        .relative(this.root, path.resolve(this.root, query))
        .split(path.sep)
        .join("/");
      if (this.entries.some((e) => e.file === relative)) query = relative;
    }
    let rows =
      mode === "hybrid" || mode === "semantic"
        ? await this.searchSemantic(query, mode)
        : this.search(query, mode);
    if (
      mode === "auto" &&
      !isTask(query, mode) &&
      !rows.some((r) => r.hits.length)
    ) {
      const tasks = this.search(query, "task");
      if (tasks.length && !rows.some((r) => r.file === query)) rows = tasks;
    }
    // When the task names an API, start with its declaration instead of
    // a component containing many of the requested behavior words.
    if (mode === "auto" && isTask(query, mode)) {
      const identifiers = new Set(
        query
          .match(/[a-zA-Z_$][\w$]*/g)
          ?.filter((x) => /[a-z][A-Z]|[A-Z].*[A-Z]|_/.test(x)),
      );
      const exact = rows.filter((r) =>
        r.hits.some((h) => identifiers.has(h.name)),
      );
      if (exact.length)
        rows = [
          ...exact.map((r) => ({
            ...r,
            hits: r.hits.filter((h) => identifiers.has(h.name)),
          })),
          ...rows.filter((r) => !exact.includes(r)),
        ];
    }
    const exactPath =
      mode === "auto" && this.entries.some((e) => e.file === query)
        ? { file: query, hits: [], score: 1 }
        : rows.find((r) => r.file === query);
    if (exactPath)
      rows = [
        { ...exactPath, hits: [] },
        ...rows.filter((r) => r.file !== query),
      ];
    const candidates = rows.filter(
      (r) => r.hits.length || (r === rows[0] && !!exactPath),
    );
    if (!candidates.length) candidates.push(...rows);
    if (!candidates.length)
      return message(
        "No match. Try a symbol, file path or another description.",
      );
    // Return only ranges not previously sent for this explicit session.
    const sessionFile = session
      ? path.join(
          this.cacheDir,
          "seen-" + digest(this.root + "\0" + session) + ".json",
        )
      : undefined;
    const seen = new Set<string>();
    if (sessionFile && fs.existsSync(sessionFile)) {
      if (fs.lstatSync(sessionFile).isSymbolicLink())
        throw Error("Unsafe session file");
      for (const key of JSON.parse(fs.readFileSync(sessionFile, "utf8")))
        seen.add(key);
    }

    // Track only files actually returned in this session. A changed hash
    // indicates a workspace edit, irrespective of which process made it.
    const history = new Map<string, string>();
    for (const key of seen)
      if (key.startsWith("@")) {
        const [file, hash] = key.slice(1).split(":");
        history.set(file, hash);
      }
    const touched = new Set<string>();
    const known = new Set<string>();
    if (editing && history.size) {
      for (const row of this.entries) {
        const prior = history.get(digest(row.file).slice(0, 24));
        if (!prior) continue;
        known.add(row.file);
        if (prior !== row.hash) touched.add(row.file);
      }
      // Never displace an explicit identifier, path, or numbered selection.
      if (
        touched.size &&
        mode === "auto" &&
        pick === 1 &&
        !exactPath &&
        isTask(query, mode) &&
        !candidates[0].hits.some((h) => query.split(/[^\w$]+/).includes(h.name))
      ) {
        const rank = (r: (typeof candidates)[number]) =>
          r.score * (touched.has(r.file) ? 1.25 : 1);
        candidates.sort((a, b) => rank(b) - rank(a));
      }
    }
    const choice = candidates[pick - 1];
    if (!choice) throw Error("Candidate out of range");
    let hit = choice.hits[0];
    if (editing && !hit) {
      const file = this.entries.find((e) => e.file === choice.file);
      const first = file?.symbols.find((s) => s.exported) ?? file?.symbols[0];
      if (first) hit = { ...first, score: 1 };
    }
    const keys = conceptsFor(query);
    const named =
      hit && queryTerms(hit.name).filter((k) => keys.includes(k)).length;
    const close =
      !exactPath &&
      candidates.length > 1 &&
      candidates[1].score >= candidates[0].score * 0.85;
    const exact =
      choice.file === query ||
      hit?.name.toLowerCase() === query.trim().toLowerCase();
    const confidence =
      pick !== 1
        ? "selected"
        : close
          ? "ambiguous"
          : exact
            ? "high"
            : !named || mode === "semantic"
              ? "low"
              : named >= 2
                ? "high"
                : "medium";
    const title = "// " + confidence + (hit ? " · " + hit.name : "");
    const hints: string[] = [];
    if (close || confidence === "low") {
      candidates.slice(0, 3).forEach((row, i) => {
        if (i + 1 !== pick)
          hints.push(
            "// --pick " +
              (i + 1) +
              " " +
              row.file +
              (row.hits[0]
                ? ":" + row.hits[0].line + " " + row.hits[0].name
                : ""),
          );
      });
    }
    if (hit && intent !== "lookup") {
      const entry = this.entries.find((e) => e.file === choice.file)!;
      let symbol = entry.symbols.find(
        (s) => s.name === hit.name && s.line === hit.line,
      )!;
      if (symbol.kind === "nested")
        symbol =
          entry.symbols.find(
            (s) => s.exported && s.line <= hit.line && s.end >= hit.end,
          ) ?? symbol;
      const views =
        editing &&
        (mode === "auto" || mode === "task") &&
        pick === 1 &&
        !exact &&
        !exactPath &&
        isTask(query, mode)
          ? viewFiles(query, candidates, touched)
          : [];
      const index = new Map(this.entries.map((e) => [e.file, e]));
      const lines = new Map<string, string[]>();
      const get = (file: string) => {
        if (!lines.has(file))
          lines.set(
            file,
            checkedSource(this.root, index.get(file)!).split("\n"),
          );
        return lines.get(file)!;
      };
      const explicit =
        /[a-z][A-Z]|_/.test(hit.name) &&
        query.split(/[^\w$]+/).includes(hit.name);
      const owners =
        editing &&
        (mode === "auto" || mode === "task") &&
        !explicit &&
        !exact &&
        !exactPath &&
        pick === 1 &&
        isTask(query, mode)
          ? behaviorPlan(this.entries, query, touched, get, maxTokens, count)
          : undefined;
      const plan =
        owners ??
        (explicit && !views.includes(entry.file)
          ? undefined
          : planViews(views, query, get, maxTokens, count));
      const requestKey = "query:" + digest(query + "\0" + pick);
      const newRequest = !seen.has(requestKey);
      const refs = plan
        ? []
        : this.references(entry.file, symbol.name, symbol.line);
      const definitions = new Map([[entry.file, symbol]]);
      if (editing && !plan) {
        // Resolve imports through barrels. Prefer implementations also ranked
        // for the task, even when the primary result is a UI consumer.
        const ranked = new Set(candidates.slice(0, 10).map((r) => r.file));
        const imports = entry.bindings
          .flatMap((b) => {
            const dep = index.get(entry.targets[b.spec]);
            if (!dep || !queryTerms(b.local).some((k) => keys.includes(k)))
              return [];
            return resolveExport(index, dep, b.imported).filter((d) =>
              ranked.has(d.entry.file),
            );
          })
          .sort(
            (a, b) =>
              rows.findIndex((r) => r.file === a.entry.file) -
              rows.findIndex((r) => r.file === b.entry.file),
          );
        for (const d of imports) {
          if (definitions.has(d.entry.file)) continue;
          definitions.set(d.entry.file, d.symbol);
          refs.push(
            ...this.references(d.entry.file, d.symbol.name, d.symbol.line),
          );
          if (definitions.size >= 3) break;
        }
      }
      const uses = refs.filter(
        (r) => r.file !== entry.file && r.kind === "use",
      );
      const related = new Set(uses.map((r) => r.file));
      const revisit = known.has(entry.file);
      const predictions = new Map<string, string>();
      const snippets = plan?.snippets ?? new Map<string, Set<number>>();
      if (!plan) {
        const add = (file: string, from: number, to: number) => {
          const src = get(file);
          if (!snippets.has(file)) snippets.set(file, new Set());
          const set = snippets.get(file)!;
          for (let i = Math.max(1, from); i <= Math.min(src.length, to); i++)
            set.add(i);
        };
        const src = get(entry.file);
        if (src.length < 85 && count(src.join("\n")) < maxTokens * 0.52)
          add(entry.file, 1, src.length);
        else if (symbol.end - symbol.line < 70)
          add(entry.file, symbol.line, symbol.end);
        else add(entry.file, hit.line, Math.min(hit.end, hit.line + 24));
        if (editing) {
          // Locate task-relevant lines inside long definitions, even when a
          // callback is not declared as a separate symbol.
          if (hit.end - hit.line > 24) {
            const candidates = [];
            for (let n = hit.line; n <= Math.min(src.length, hit.end); n++) {
              const matches = queryTerms(src[n - 1]).filter((term) =>
                keys.includes(term),
              );
              if (matches.length) candidates.push({ n, score: matches.length });
            }
            for (const { n } of candidates
              .sort((a, b) => b.score - a.score)
              .slice(0, 4))
              add(entry.file, n - 2, n + 4);
          }
          for (const [file, h] of definitions) {
            if (file === entry.file) continue;

            if (get(file).length <= 70) add(file, 1, 70);
            else add(file, h.line, Math.min(h.end, h.line + 24));
          }
          for (const r of refs.filter((r) => r.kind === "use").slice(0, 20))
            for (const [from, to] of useRanges(get(r.file), r.line))
              add(r.file, from, to);
          for (const r of refs
            .filter((r) => r.kind === "import")
            .slice(0, 20)) {
            const lines = get(r.file);
            let a = r.line - 1,
              b = a;
            while (a > 0 && a > r.line - 14 && !/^\s*import\b/.test(lines[a]))
              a--;
            while (
              b + 1 < lines.length &&
              b < r.line + 12 &&
              !/from\s+["']/.test(lines[b])
            )
              b++;
            add(r.file, a + 1, b + 1);
          }
          // Large components often have more than one matching action.
          for (const h of choice.hits.slice(0, 4))
            if (h.end - h.line < 35 && h.score >= hit.score * 0.5)
              add(entry.file, h.line, h.end);
          if (!exact && !exactPath && pick === 1) {
            for (const row of candidates.slice(1, 4)) {
              const h = row.hits[0];
              // Require stronger evidence for speculative files on follow-ups.
              const threshold = touched.has(row.file)
                ? 0.4
                : revisit
                  ? 0.76
                  : 0.56;
              if (
                !h ||
                snippets.has(row.file) ||
                row.score < choice.score * threshold
              )
                continue;
              add(row.file, h.line, Math.min(h.end, h.line + 14));
            }
          }
          for (const item of companions(entry, this.entries, query)) {
            if (
              revisit &&
              !known.has(item.file) &&
              !keys.includes(item.reason) &&
              !exact
            )
              continue;
            if (
              snippets.has(item.file) ||
              refs.some((r) => r.file === item.file && r.kind === "export")
            )
              continue;
            const lines = get(item.file);
            const match = lines.findIndex((line) => line.includes(symbol.name));
            add(
              item.file,
              match < 0 ? 1 : match - 1,
              match < 0 ? 6 : match + 3,
            );
            predictions.set(item.file, item.reason);
          }
        } else
          for (const r of uses.slice(0, 20)) {
            add(r.file, r.line - 2, r.line + (intent === "refactor" ? 8 : 3));
          }
        for (const r of refs) {
          if (
            r.kind === "export" ||
            (r.kind === "import" && related.has(r.file))
          )
            add(r.file, r.line, r.line);
        }
      }
      let output =
        close && !plan ? "// ambiguous · --pick 2 for another file\n" : "";
      let omitted = 0,
        repeat = 0,
        sent = 0;
      // Keep the main definition first. Give relevant recent edits priority
      // over unrelated callers, without introducing any new candidate.
      const priority = (file: string) =>
        file === entry.file
          ? 0
          : touched.has(file)
            ? 1
            : definitions.has(file)
              ? 2
              : 3;
      const ordered = plan
        ? [...snippets]
        : [...snippets].sort(([a], [b]) => priority(a) - priority(b));
      for (const [file, set] of ordered) {
        const source = get(file);
        let ids = [...set].sort((a, b) => a - b);
        // Include both neighbours so an insertion or deletion also returns
        // its boundaries. Repeated windows use positions to avoid merging
        // identical blocks. Drop stale windows so reverts are visible.
        const prefix = digest(file).slice(0, 24) + ":";
        const windows = new Map<number, string>();
        if (sessionFile && editing) {
          const counts = new Map<string, number>();
          for (let i = 0; i < source.length; i++) {
            const key = digest(
              JSON.stringify([source[i - 1], source[i], source[i + 1]]),
            ).slice(0, 32);
            windows.set(i + 1, key);
            counts.set(key, (counts.get(key) ?? 0) + 1);
          }
          for (const [n, key] of windows)
            windows.set(
              n,
              prefix + key + (counts.get(key)! > 1 ? ":" + n : ""),
            );
          if (
            !plan &&
            adaptive &&
            file === entry.file &&
            revisit &&
            ids.length
          ) {
            const overlap =
              ids.filter((n) => seen.has(windows.get(n)!)).length / ids.length;
            maxTokens = Math.round(maxTokens * (1 - 0.6 * overlap));
          }
          const valid = new Set(windows.values());
          for (const key of seen)
            if (key.startsWith(prefix) && !valid.has(key)) seen.delete(key);
        }
        const id = (n: number) =>
          windows.get(n) ??
          digest(file + "\0" + index.get(file)!.hash + "\0" + n);
        if (plan && sessionFile) {
          const unseen = ids.filter((n) => !seen.has(id(n)));
          repeat += ids.length - unseen.length;
          if (unseen.length !== ids.length)
            ids = owners
              ? owners.delta(file, unseen, newRequest)
              : plan.delta(file, unseen);
        }
        for (let j = 0; j < ids.length;) {
          const first = ids[j++];
          if (!plan && sessionFile && seen.has(id(first))) {
            repeat++;
            continue;
          }
          let last = first;
          while (
            ids[j] === last + 1 &&
            (plan || !sessionFile || !seen.has(id(last + 1)))
          )
            last = ids[j++];
          const render = (end: number) =>
            "// " +
            (predictions.has(file)
              ? "possible " + predictions.get(file) + " · "
              : "") +
            file +
            ":" +
            first +
            "-" +
            end +
            "\n" +
            source.slice(first - 1, end).join("\n") +
            "\n";
          const budget =
            !plan &&
            file === entry.file &&
            (related.size || (editing && snippets.size > 1))
              ? Math.floor(maxTokens * 0.6)
              : maxTokens;
          let end = last;
          if (count(output + render(last)) > budget) {
            let lo = first - 1,
              hi = last;
            while (lo < hi) {
              const mid = Math.ceil((lo + hi) / 2);
              if (count(output + render(mid)) <= budget) lo = mid;
              else hi = mid - 1;
            }
            end = lo;
            omitted++;
          }
          if (end < first) continue;
          output += render(end);
          sent++;
          if (sessionFile) {
            for (let n = first; n <= end; n++) seen.add(id(n));
            if (editing) {
              const key = prefix.slice(0, -1);
              const before = history.get(key);
              const hash = index.get(file)!.hash;
              if (before) seen.delete("@" + prefix + before);
              seen.add("@" + prefix + hash);
              history.set(key, hash);
            }
          }
        }
      }
      if (sessionFile && (sent || editing)) {
        if (editing) {
          for (const key of seen)
            if (key.startsWith("query:")) seen.delete(key);
          seen.add(requestKey);
        }
        const temp = path.join(this.cacheDir, randomUUID() + ".tmp");
        fs.writeFileSync(temp, JSON.stringify([...seen].slice(-8000)), {
          mode: 0o600,
          flag: "wx",
        });
        fs.renameSync(temp, sessionFile);
      }
      if (!sent)
        return message(
          repeat && !omitted ? "No new lines." : "Increase --tokens.",
        );
      if (omitted || uses.length > 20 || plan?.risk === "high") {
        const note = "// Partial results";
        if (count(output + note) <= maxTokens) output += note;
      }
      return output;
    }
    const consumers = this.entries.filter((e) =>
      e.dependencies.includes(choice.file),
    );
    const tests = consumers.filter((e) =>
      /(^|[/.])(__tests__|tests?|spec)([/.]|$)/i.test(e.file),
    );
    const others = consumers.filter(
      (e) =>
        !tests.includes(e) &&
        (e.symbols.length > 0 ||
          !e.forwards.some((f) => f.spec && e.targets[f.spec] === choice.file)),
    );
    for (const [label, files] of [
      ["Test imports", tests],
      ["Imported by", others],
    ] as const) {
      if (files.length)
        hints.push(
          "// " +
            label +
            " " +
            files
              .slice(0, 2)
              .map((e) => e.file)
              .join(", ") +
            (files.length > 2 ? " +" + (files.length - 2) : ""),
        );
    }
    let prefix = title + "\n";
    for (const line of hints) {
      const next = prefix + line + "\n";
      if (count(next) <= Math.min(180, maxTokens / 3)) prefix = next;
    }
    if (
      count(prefix) > maxTokens / 3 ||
      (compact && !close && confidence !== "low")
    )
      prefix = "";
    const chosen = hit ? { ...choice, hits: [hit] } : choice;
    const body = this.renderContext(
      {
        query,
        mode:
          mode === "symbol" || (mode === "auto" && exact) ? "symbol" : "task",
        maxTokens: maxTokens - count(prefix),
        depth,
      },
      [chosen],
    );
    if (!body) return message("Increase --tokens.");
    return count(prefix + body) <= maxTokens ? prefix + body : body;
  }
  private renderContext(
    {
      query,
      maxTokens = 4000,
      depth = 1,
      mode = "auto",
      adaptive = true,
    }: {
      query: string;
      maxTokens?: number;
      depth?: number;
      mode?: SearchMode;
      adaptive?: boolean;
    },
    rows?: ReturnType<CodeAtlas["search"]>,
  ) {
    if (!Number.isSafeInteger(maxTokens) || maxTokens < 1)
      throw Error("Expected positive token budget");
    if (!Number.isSafeInteger(depth) || depth < 0) throw Error("Invalid depth");
    const tokenizer = (encoder ??= new Tiktoken(encoding));
    const encode = (s: string) => tokenizer.encode(s, [], []);
    let output = "";
    const indexed = new Map(this.entries.map((e) => [e.file, e]));
    const sections = this.contextSections(
      query,
      indexed,
      depth,
      mode,
      rows,
      adaptive,
    );
    const emitted = new Set<string>();
    const sources = new Map<string, string[]>();
    let used = 0;
    const packed = new Set<(typeof sections)[number]>();
    const keys = new Set(conceptsFor(query));
    for (const section of sections) {
      if (packed.has(section)) continue;
      packed.add(section);
      const { file, alias } = section;
      let { line, end } = section;
      if (used >= maxTokens) break;
      let header =
        (output ? "\n\n" : "") +
        "// " +
        file +
        ":" +
        line +
        (alias ? " (as " + alias + ")" : "") +
        "\n";
      if (used + encode(header).length >= maxTokens) continue;
      let lines = sources.get(file);
      if (!lines) {
        const filename = path.join(this.root, file);
        if (fs.realpathSync(filename) !== filename)
          throw Error("Path changed, refresh index");
        const source = fs.readFileSync(filename, "utf8");
        if (digest(source) !== indexed.get(file)?.hash)
          throw Error("Source changed, refresh index");
        lines = source.split("\n");
        sources.set(file, lines);
      }
      // Merge neighbouring declarations only across whitespace. Never let a
      // dependency displace the main hit or hide a renamed import.
      if (adaptive && !alias && Number.isFinite(end)) {
        const nearby = sections.filter(
          (s) => s.file === file && !s.alias && s !== section && !packed.has(s),
        );
        for (const other of nearby.sort(
          (a, b) => Math.abs(a.line - line) - Math.abs(b.line - line),
        )) {
          const gap = lines.slice(
            Math.min(end, other.end),
            Math.max(line, other.line) - 1,
          );
          if (gap.length > 3 || gap.some((l) => l.trim())) continue;
          const start = Math.min(line, other.line),
            stop = Math.max(end, other.end);
          const merged =
            (output ? "\n\n" : "") + "// " + file + ":" + start + "\n";
          if (
            encode(output + merged + lines.slice(start - 1, stop).join("\n"))
              .length <= maxTokens
          ) {
            line = start;
            end = stop;
            header = merged;
            packed.add(other);
          }
        }
      }
      // Compare equivalent located snippets, including repeated path headers.
      if (
        adaptive &&
        !alias &&
        !emitted.has(file) &&
        lines.length <= 100 &&
        isTask(query, mode) &&
        Number.isFinite(end)
      ) {
        const rest = sections.filter(
          (s) => s !== section && s.file === file && !packed.has(s),
        );
        if (!rest.some((s) => s.alias)) {
          const full =
            output +
            (output ? "\n\n" : "") +
            "// " +
            file +
            ":1\n" +
            lines.join("\n").trimEnd();
          const pieces =
            output +
            header +
            lines.slice(line - 1, end).join("\n") +
            rest
              .map(
                (s) =>
                  "\n\n// " +
                  file +
                  ":" +
                  s.line +
                  "\n" +
                  lines.slice(s.line - 1, s.end).join("\n"),
              )
              .join("");
          const cost = encode(full).length;
          if (cost <= maxTokens && cost <= encode(pieces).length) {
            for (const s of rest) packed.add(s);
            output = full;
            used = cost;
            continue;
          }
        }
      }
      emitted.add(file);
      const candidate = output + header + lines.slice(line - 1, end).join("\n");
      const tokens = encode(candidate);
      if (tokens.length > maxTokens) {
        // Preserve the signature and the best matching window when an
        // implementation is larger than the remaining budget.
        if (adaptive && end - line > 5) {
          let best = -1,
            score = 0;
          for (let i = line; i < Math.min(end, lines.length); i++) {
            const n = queryTerms(lines[i]).filter((k) => keys.has(k)).length;
            if (n > score) {
              best = i;
              score = n;
            }
          }
          if (best > line + 1) {
            let focused = "";
            for (let radius = 0; radius <= 16; radius++) {
              const start = Math.max(line, best - radius);
              const snippet =
                output +
                header +
                lines[line - 1] +
                "\n// … " +
                file +
                ":" +
                (start + 1) +
                "\n" +
                lines.slice(start, Math.min(end, best + radius + 1)).join("\n");
              if (encode(snippet).length > maxTokens) break;
              focused = snippet;
            }
            if (focused) {
              output = focused;
              used = encode(output).length;
              continue;
            }
          }
        }
        if (output) continue;
        let count = maxTokens;
        while (count > 0) {
          const clipped = tokenizer
            .decode(tokens.slice(0, count))
            .replace(/�+$/u, "");
          if (encode(clipped).length <= maxTokens) return clipped;
          count--;
        }
        return output;
      }
      used = tokens.length;
      output = candidate;
    }
    return output;
  }

  private contextSections(
    query: string,
    indexed: Map<string, Entry>,
    depth: number,
    mode: SearchMode,
    rows = this.search(query, mode),
    adaptive = true,
  ) {
    type SymbolInfo = Entry["symbols"][number];
    type Section = { file: string; line: number; end: number; alias?: string };
    const sections: Section[] = [];
    const queue: { entry: Entry; symbol: SymbolInfo; level: number }[] = [];
    const seen = new Set<SymbolInfo>();
    const ranges = new Map<string, Section[]>();
    function add(
      entry: Entry,
      symbol: SymbolInfo,
      level: number,
      alias?: string,
    ) {
      if (seen.has(symbol)) return;
      seen.add(symbol);
      queue.push({ entry, symbol, level });
      const { line, end } = symbol;
      const existing = ranges.get(entry.file) ?? [];
      if (existing.some((s) => line <= s.end && s.line <= end)) return;
      const section = { file: entry.file, line, end, alias };
      existing.push(section);
      ranges.set(entry.file, existing);
      sections.push(section);
    }
    const task = isTask(query, mode);
    const keys = conceptsFor(query);
    const matches = rows
      .flatMap((row) => row.hits.map((hit) => ({ file: row.file, ...hit })))
      .sort((a, b) => b.score - a.score);
    for (const hit of matches) {
      if (task && queue.length) break;
      const entry = indexed.get(hit.file)!;
      const symbol = entry.symbols.find(
        (s) => s.name === hit.name && s.line === hit.line,
      )!;
      // An incidental match inside a callback often needs its enclosing state.
      if (task && adaptive && symbol.kind === "nested") {
        const parent = entry.symbols
          .filter(
            (s) =>
              s !== symbol &&
              s.line <= symbol.line &&
              s.end >= symbol.end &&
              s.kind !== "nested",
          )
          .sort((a, b) => a.end - a.line - (b.end - b.line))[0];
        const focused = queryTerms(symbol.name).some((k) => keys.includes(k));
        // Short hooks often close over state that lives outside the callback.
        const compactHook =
          parent &&
          /^use[A-Z]/.test(parent.name) &&
          parent.end - parent.line < 50;
        if (
          parent &&
          (!focused || compactHook) &&
          parent.end - parent.line <= 100
        ) {
          add(entry, parent, 0);
          continue;
        }
      }
      add(entry, symbol, 0);
    }
    if (!matches.length)
      for (const row of rows)
        sections.push({ file: row.file, line: 1, end: Infinity });
    for (const { entry, symbol, level } of queue) {
      if (level >= depth) break;
      const refs = new Set(symbol.references);
      for (const binding of entry.bindings) {
        if (!refs.has(binding.local)) continue;
        const dep = indexed.get(entry.targets[binding.spec]);
        if (!dep) continue;
        for (const target of resolveExport(indexed, dep, binding.imported)) {
          // Keep the requested implementation ahead of incidental UI imports.
          if (
            task &&
            adaptive &&
            target.symbol.end - target.symbol.line > 8 &&
            !queryTerms(binding.local + " " + target.symbol.name).some((k) =>
              keys.includes(k),
            ) &&
            keys.filter((k) => target.symbol.keywords.includes(k)).length < 2
          )
            continue;
          add(
            target.entry,
            target.symbol,
            level + 1,
            binding.local !== target.symbol.name ? binding.local : undefined,
          );
        }
      }
      for (const s of entry.symbols)
        if (s.kind !== "method" && s.kind !== "nested" && refs.has(s.name))
          add(entry, s, level + 1);
    }
    return sections;
  }
}

// Re-exports are transparent to symbol depth. Track (module, export) pairs
// separately because a cycle can revisit a file through a different alias.
function resolveExport(index: Map<string, Entry>, entry: Entry, name: string) {
  const pending = [{ entry, name }];
  const visited = new Set<string>();
  const result: { entry: Entry; symbol: Entry["symbols"][number] }[] = [];
  for (const { entry, name } of pending) {
    const key = entry.file + "\0" + name;
    if (visited.has(key)) continue;
    visited.add(key);
    const explicit = entry.forwards.filter((f) => f.name === name);
    const local = name === "default" ? entry.defaultName : name;
    function follow(original: string, spec?: string) {
      const imported = spec
        ? undefined
        : entry.bindings.find((b) => b.local === original);
      const source = spec ?? imported?.spec;
      if (source) {
        const dep = index.get(entry.targets[source]);
        if (dep)
          pending.push({ entry: dep, name: imported?.imported ?? original });
      } else {
        for (const symbol of entry.symbols)
          if (
            symbol.kind !== "method" &&
            symbol.kind !== "nested" &&
            symbol.name === original
          )
            result.push({ entry, symbol });
      }
    }
    if (explicit.length) for (const f of explicit) follow(f.original, f.spec);
    else if (local && entry.exports.includes(name)) follow(local);
    else if (name !== "default")
      for (const f of entry.forwards) if (f.name === "*") follow(name, f.spec);
  }
  return result;
}
