import { russianAliases, russianStopWords } from "./locales/ru.js";
// Canonical concepts for common product and programming terms. Unknown
// vocabulary still participates through project-specific words and IDF.
const groups = [
  "auth authentication authorization login signin authenticate",
  "logout signout",
  "register registration signup",
  "account user",
  "profile",
  "password",
  "email",
  "valid validate validation verify check",
  "error failed failure exception",
  "create add new",
  "edit update change",
  "delete remove destroy erase trash",
  "save persist",
  "search find lookup",
  "filter",
  "sort order",
  "send submit",
  "form",
  "fetch request",
  "response",
  "loading loader spinner pending",
  "page pagination paginated",
  "limit",
  "button",
  "icon",
  "dialog modal popup",
  "drawer sidebar",
  "channel",
  "input",
  "notification alert",
  "archived archive",
  "settings preferences",
  "cart basket",
  "payment pay checkout",
  "price cost",
  "file",
  "size",
  "upload",
  "download",
  "comment",
  "article post",
  "message",
  "websocket ws socket",
  "subscribe subscription",
  "debounce delay",
  "event",
  "date",
  "time",
  "theme",
  "dark",
  "light",
  "language locale",
  "route router routing",
  "navigation navbar",
  "token",
  "refresh reload",
  "cache",
  "image picture",
  "sound audio",
  "list",
];
const concepts = new Map<string, string>();
const stems: [string, string][] = [];
for (const group of groups) {
  const [key, ...aliases] = group.split(" ");
  for (const word of [key, ...aliases, ...russianAliases[key].split(" ")]) {
    concepts.set(word, key);
    if (/^\p{Script=Cyrillic}/u.test(word)) stems.push([word, key]);
  }
}
stems.sort((a, b) => b[0].length - a[0].length);
const stop = new Set([
  ...russianStopWords.split(" "),
  ..."a an and the before until after then while of to on from for in is with how where when do does can fix implement handle use get set function const return export default react component ts tsx js jsx src".split(
    " ",
  ),
]);
function normalize(word: string) {
  if (concepts.has(word)) return concepts.get(word)!;
  if (/^\p{Script=Cyrillic}/u.test(word))
    return stems.find(([prefix]) => word.startsWith(prefix))?.[1] ?? word;
  const singular = word.replace(/ies$/, "y").replace(/([^s])s$/, "$1");
  return concepts.get(singular) ?? singular;
}
export function terms(text: string, unique = true) {
  const words =
    text
      .replace(/([A-Z]+)([A-Z][a-z])/g, "$1 $2")
      .replace(/([a-z0-9])([A-Z])/g, "$1 $2")
      .toLowerCase()
      .match(/[\p{L}\p{N}]+/gu) ?? [];
  const result = words
    .filter((w) => w.length > 1 && !stop.has(w))
    .map(normalize);
  return unique ? [...new Set(result)] : result;
}

// Expand descriptions of common UI behavior at query time only. Keep the
// original terms so a project-specific literal name can still win.
export function conceptsFor(query: string) {
  const keys = new Set(terms(query));
  const any = (...words: string[]) => words.some((w) => keys.has(w));
  const add = (...words: string[]) => words.forEach((w) => keys.add(w));
  if (any("mailbox", "mail")) add("email");
  if (any("malformed", "invalid", "incorrect", "валидность")) add("valid");
  if (
    any("wait", "pause", "idle", "stop", "перестал", "пауза") &&
    any("typing", "keystroke", "input", "key", "печатать")
  )
    add("debounce", "timeout");
  if (any("kb", "mb", "gb", "byte", "kib", "mib")) add("file", "size");
  if (any("timestamp")) add("date");
  if (any("minute") && any("30")) add("half", "hour");
  if (
    any("clear", "purge") &&
    any("archived", "history", "cache", "notification")
  )
    add("delete");
  if (any("snap", "nearest", "округлить")) add("round");
  if (
    any("room", "topic", "stream") &&
    any("listen", "message", "subscribe", "event", "join")
  )
    add("channel", "subscribe");
  if (any("listen", "listener") && any("channel", "message"))
    add("websocket", "subscribe");
  if (
    any("more", "next", "bottom", "infinite") &&
    any("fetch", "load", "loading", "scroll", "batch")
  )
    add("page", "limit");
  if (
    any("viewport", "position", "scroll") &&
    any("reset", "restore", "route", "navigation", "top")
  )
    add("scroll", "top");
  return [...keys];
}

type Document = {
  file: string;
  dependencies: string[];
  symbols: {
    kind: string;
    name: string;
    line: number;
    end: number;
    keywords: string[];
    counts: number[];
    comments: string[];
  }[];
};
export type Ranked = {
  file: string;
  score: number;
  hits: { name: string; line: number; end: number; score: number }[];
}[];
function lexical(entries: Document[], keys: string[]): Ranked {
  const freq = new Map<string, number>();
  let total = 0;
  const docs = entries.flatMap((e) => {
    const path = new Set(
      terms(
        e.file
          .replace(/\/index\.[^.]+$/i, "")
          .split("/")
          .slice(-3)
          .join("/"),
      ),
    );
    return e.symbols.map((s) => {
      const title = new Set(terms(s.name));
      const length = s.counts.reduce((a, b) => a + b, 0);
      total += length;
      const counts = keys.map((k) => {
        const i = s.keywords.indexOf(k);
        const tf =
          (s.counts[i] ?? 0) +
          6 * Number(title.has(k)) +
          0.6 * Number(s.comments.includes(k));
        if (tf) freq.set(k, (freq.get(k) ?? 0) + 1);
        return tf;
      });
      return { e, s, path, title, length, counts };
    });
  });
  const avg = total / docs.length || 1;
  const idf = keys.map((k) =>
    Math.log((docs.length + 1) / ((freq.get(k) ?? 0) + 0.5)),
  );
  const byFile = new Map<string, Ranked[number]>();
  for (const { e, s, path, title, length, counts } of docs) {
    let score = 0,
      matched = 0,
      named = 0;
    // BM25 with weighted term frequencies, k1=1.2 and b=0.65.
    counts.forEach((tf, i) => {
      if (!tf) return;
      matched++;
      const key = keys[i];
      if (title.has(key)) named++;
      score +=
        ((idf[i] * tf * 2.2) / (tf + 1.2 * (0.35 + (0.65 * length) / avg))) *
        (path.has(key) ? 1.15 : 1);
    });
    if (!matched) continue;
    const locationMatches = keys.filter((k) => path.has(k)).length;
    score *= 1 + 0.18 * locationMatches;
    // Prefer implementations with broad coverage over coincidental mentions.
    score *= (1 + 0.52 * named) * (1 + 0.28 * (matched - 1));
    if (["interface", "typealias"].includes(s.kind) || /^[A-Z_]+$/.test(s.name))
      score *= 0.55;
    // A named action is usually more specific than the entire component
    // containing it. A generic inner callback should defer to its parent.
    if (s.kind === "nested") {
      if (!named) score *= 0.7;
      else if (named >= 2 && named === title.size) score *= 1.3;
    }
    const row = byFile.get(e.file) ?? { file: e.file, score: 0, hits: [] };
    row.hits.push({ name: s.name, line: s.line, end: s.end, score });
    row.score = Math.max(row.score, score);
    byFile.set(e.file, row);
  }
  for (const r of byFile.values()) r.hits.sort((a, b) => b.score - a.score);
  return [...byFile.values()].sort((a, b) => b.score - a.score);
}

// Weighted reciprocal rank fusion. Graph support is a vote from other
// candidates, never proof that two symbols call each other.
export function taskSearch(
  entries: Document[],
  query: string,
  vectors: Ranked = [],
): Ranked {
  const keys = conceptsFor(query);
  const text = keys.length ? lexical(entries, keys) : [];
  if (!text.length) return vectors;
  const neighbors = new Map<string, Set<string>>();
  for (const { file, dependencies } of entries) {
    for (const dep of dependencies) {
      for (const [a, b] of [
        [file, dep],
        [dep, file],
      ]) {
        if (!neighbors.has(a)) neighbors.set(a, new Set());
        neighbors.get(a)!.add(b);
      }
    }
  }
  const support = new Map<string, number>();
  for (const list of [text, vectors]) {
    list.slice(0, 12).forEach(({ file }, i) => {
      const adjacent = neighbors.get(file);
      if (!adjacent) return;
      for (const other of adjacent)
        if (other !== file)
          support.set(
            other,
            (support.get(other) ?? 0) +
              1 / ((i + 1) * Math.sqrt(adjacent.size)),
          );
    });
  }
  const graph = [...support].sort((a, b) => b[1] - a[1]);
  const graphRank = new Map(graph.map(([f], i) => [f, i + 1]));
  const merged = new Map<string, Ranked[number]>();
  const symbols = new Map<string, Ranked[number]["hits"][number]>();
  const top = text[0].score;
  const evidence = text
    .slice(0, 3)
    .some((r) => terms(r.hits[0].name).some((k) => keys.includes(k)));
  for (const list of [text, vectors]) {
    list.forEach((row, i) => {
      const acc = merged.get(row.file) ?? {
        file: row.file,
        score: 0,
        hits: [],
      };
      row.hits.forEach((h, j) => {
        const id = row.file + "\0" + h.line + "\0" + h.name;
        let result = symbols.get(id);
        if (!result) {
          result = { ...h, score: 0 };
          acc.hits.push(result);
          symbols.set(id, result);
        }
        const weight =
          list === text
            ? 0.65 + (0.65 * h.score) / top
            : evidence
              ? 0.35
              : 0.85;
        result.score += weight / (8 + i + 1 + j);
      });
      merged.set(row.file, acc);
    });
  }
  for (const row of merged.values()) {
    const rank = graphRank.get(row.file);
    for (const h of row.hits) {
      if (rank) h.score += 0.13 / (8 + rank);
      const name = terms(h.name);
      const coverage = name.filter((k) => keys.includes(k)).length;
      h.score *=
        1 + 0.2 * coverage + (0.32 * coverage) / Math.max(1, name.length);
      if (h.name.toLowerCase() === query.trim().toLowerCase()) h.score *= 2;
    }
    row.hits.sort((a, b) => b.score - a.score);
    row.score = row.hits[0].score;
  }
  return [...merged.values()].sort((a, b) => b.score - a.score);
}
