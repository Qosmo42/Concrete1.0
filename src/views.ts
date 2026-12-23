import path from "node:path";
import { compiler } from "./compiler.js";
import { terms } from "./task.js";
import type ts from "typescript";

type Candidate = { file: string; hits: { name: string }[] };
type Range = {
  start: number;
  end: number;
  score: number;
  relevantJSX: boolean;
};
const words = (s: string) =>
  terms(
    s
      .replace(/metadata/gi, "meta")
      .replace(/\bdirector(?:y|ies)\b/gi, "list")
      .replace(/\bsubmission\b/gi, "submit"),
  );

// Assign each coordinated phrase its strongest distinct component. A body
// mention alone is weak evidence: prefer names and adjacent words.
export function viewFiles(
  query: string,
  rows: Candidate[],
  changed: Set<string>,
) {
  const clauses = query
    .split(/\s*(?:,|&|\+|\band\b|\sи\s)\s*/iu)
    .map(words)
    .filter((c) => c.length);
  if (clauses.length < 2) return [];
  const all = words(query);
  const pool = rows.slice(0, 24).flatMap(({ file, hits }, rank) => {
    if (!/\.[jt]sx?$/i.test(file) || /\.(?:test|spec|stories)\./i.test(file))
      return [];
    const stem = path.basename(file, path.extname(file));
    const name = stem === "index" ? hits[0]?.name : stem;
    if (!name || (!/^[A-Z]/.test(name) && !file.endsWith("x"))) return [];
    const parts = words(name);
    if (!parts.some((p) => all.includes(p))) return [];
    return [{ file, rank, parts }];
  });
  const chosen = new Set<string>();
  for (const clause of clauses) {
    let best = "",
      max = 0;
    for (const { file, rank, parts } of pool) {
      const match = parts.filter((p) => clause.includes(p));
      if (!match.length) continue;
      const prefix = parts.every((p, i) => clause[i] === p);
      const score =
        match.length * 2 +
        match.length / parts.length +
        (prefix ? 2 : 0) +
        parts.filter((p) => all.includes(p)).length * 0.5 +
        1 / (rank + 1) +
        (changed.has(file) ? 0.8 : 0);
      if (score > max) {
        best = file;
        max = score;
      }
    }
    if (best && max >= 3) chosen.add(best);
    if (chosen.size === 4) break;
  }
  // A coordinated feature can describe one view and an aspect of another
  // (e.g. preview and detail). Keep a recently edited sibling in contention.
  if (chosen.size === 1) {
    const sibling = pool.find(
      (r) => !chosen.has(r.file) && changed.has(r.file) && r.rank < 5,
    );
    if (sibling) chosen.add(sibling.file);
  }
  return chosen.size >= 2 ? [...chosen] : [];
}

function regions(file: string, lines: string[], query: string) {
  const t = compiler();
  const tree = t.createSourceFile(
    file,
    lines.join("\n"),
    t.ScriptTarget.Latest,
    true,
    t.ScriptKind.TSX,
  );
  const line = (n: number) => tree.getLineAndCharacterOfPosition(n).line + 1;
  const keys = words(query);
  const ranges: Range[] = [];
  let jsx = false;
  function visit(n: ts.Node) {
    const element =
      t.isJsxElement(n) || t.isJsxSelfClosingElement(n) || t.isJsxFragment(n);
    if (element) jsx = true;
    const fn =
      t.isConstructorDeclaration(n) ||
      t.isMethodDeclaration(n) ||
      t.isFunctionDeclaration(n) ||
      (t.isVariableStatement(n) &&
        n.declarationList.declarations.some(
          (d) =>
            d.initializer &&
            (t.isArrowFunction(d.initializer) ||
              t.isFunctionExpression(d.initializer)),
        ));
    if (
      fn ||
      element ||
      t.isJsxOpeningElement(n) ||
      t.isVariableStatement(n) ||
      t.isExpressionStatement(n)
    ) {
      const start = line(n.getStart(tree)),
        end = line(n.end);
      if (end - start <= 100) {
        const matches = words(n.getText(tree)).filter((k) =>
          keys.includes(k),
        ).length;
        const name = "name" in n && n.name ? n.name.getText(tree) : "";
        const control =
          (t.isJsxSelfClosingElement(n) || t.isJsxElement(n)) &&
          /^(input|textarea|button|select|form)$/i.test(
            (t.isJsxElement(n) ? n.openingElement : n).tagName.getText(tree),
          );
        const named = words(name).some((k) => keys.includes(k));
        ranges.push({
          start,
          end,
          relevantJSX: element && matches >= 2,
          score:
            (control ? 9 : fn ? 4 : element ? 2 : 0) +
            matches * 2 +
            (named ? 3 : 0) +
            (t.isConstructorDeclaration(n) ? 7 : 0),
        });
      }
    }
    t.forEachChild(n, visit);
  }
  visit(tree);
  return jsx
    ? ranges.sort((a, b) => b.score - a.score || a.start - b.start)
    : [];
}

function render(file: string, lines: string[], ids: Set<number>) {
  const sorted = [...ids].sort((a, b) => a - b);
  let text = "";
  for (let i = 0; i < sorted.length;) {
    const first = sorted[i++];
    let last = first;
    while (sorted[i] === last + 1) last = sorted[i++];
    text +=
      "// " +
      file +
      ":" +
      first +
      "-" +
      last +
      "\n" +
      lines.slice(first - 1, last).join("\n") +
      "\n";
  }
  return text;
}

// Predict the need for another read from coverage, without a model call.
// Spend unused space from small views on larger ones. Never truncate a JSX
// node just to fill the remaining budget.
export function planViews(
  files: string[],
  query: string,
  get: (file: string) => string[],
  budget: number,
  count: (s: string) => number,
) {
  if (files.length < 2 || budget < files.length * 12) return;
  // Avoid building an extra syntax tree for generated bundles.
  if (
    files.some(
      (file) =>
        get(file).length > 5000 || get(file).some((l) => l.length > 16000),
    )
  )
    return;
  const plans = files.map((file) => {
    const lines = get(file);
    const blocks = regions(file, lines, query);
    const full = new Set(lines.map((_, i) => i + 1));
    return {
      file,
      lines,
      blocks,
      full,
      cost: count(render(file, lines, full)),
    };
  });
  if (plans.some((p) => !p.blocks.length)) return;
  const limits = new Map<string, number>();
  let remaining = budget - 8;
  for (const p of [...plans].sort((a, b) => a.cost - b.cost)) {
    const share = Math.min(
      p.cost,
      Math.floor(remaining / (plans.length - limits.size)),
    );
    limits.set(p.file, share);
    remaining -= share;
  }
  const snippets = new Map<string, Set<number>>();
  const regionsByFile = new Map<string, Range[]>();
  let risk: "low" | "medium" | "high" = "low";
  for (const { file, lines, blocks, full, cost } of plans) {
    const limit = limits.get(file)!;
    regionsByFile.set(file, blocks);
    if (cost <= limit) {
      snippets.set(file, full);
      continue;
    }
    let ids = new Set<number>();
    let used = 0;
    for (const { start, end, score } of blocks.slice(0, 60)) {
      if (score <= 0 || limit - used < 8) break;
      const next = new Set(ids);
      for (let i = start; i <= end; i++) next.add(i);
      if (next.size === ids.size) continue;
      const size = count(render(file, lines, next));
      if (size <= limit) {
        ids = next;
        used = size;
      }
    }
    if (!ids.size) return;
    if (
      blocks
        .slice(0, 3)
        .some((b) => b.score >= 8 && (!ids.has(b.start) || !ids.has(b.end)))
    )
      risk = "high";
    else if (risk === "low") risk = "medium";
    snippets.set(file, ids);
  }
  // Deduplication may split a tag or method. Restore its smallest complete
  // enclosing unit when there is room inside this file's reservation.
  function delta(file: string, unseen: number[]) {
    if (!unseen.length) return [];
    const limit = limits.get(file)!;
    const blocks = regionsByFile.get(file)!;
    const lines = get(file);
    let ids = new Set(unseen);
    const selected = snippets.get(file)!;
    // Many tiny deltas can cost more in headers than the original blocks.
    if (count(render(file, lines, ids)) > limit)
      return [...selected].sort((a, b) => a - b);
    const small = blocks
      .filter((b) => b.end - b.start <= 18)
      .sort((a, b) => a.end - a.start - (b.end - b.start));
    const restored = new Set<Range>();
    for (const n of unseen) {
      const block = small.find((b) => b.start <= n && b.end >= n);
      if (!block || restored.has(block)) continue;
      restored.add(block);
      const next = new Set(ids);
      for (let j = block.start; j <= block.end; j++) next.add(j);
      if (next.size !== ids.size && count(render(file, lines, next)) <= limit)
        ids = next;
    }
    // Restore a short, directly matching JSX element when a changed
    // neighbour points to surrounding markup the agent will need to edit.
    for (const block of small
      .filter((b) => b.relevantJSX && b.end - b.start <= 6)
      .slice(0, 8)) {
      if (!unseen.some((n) => Math.abs(n - block.start) <= 10)) continue;
      const next = new Set(ids);
      for (let j = block.start; j <= block.end; j++)
        if (selected.has(j)) next.add(j);
      if (next.size !== ids.size && count(render(file, lines, next)) <= limit)
        ids = next;
    }
    return [...ids].sort((a, b) => a - b);
  }
  return { snippets, risk, delta };
}
