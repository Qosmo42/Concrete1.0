import type ts from "typescript";
import { terms } from "./task.js";

type Site = {
  line: number;
  end: number;
  name: string;
  keys: string[];
  kind: "element" | "callback" | "field";
  props?: Record<string, string>;
};
type Module = {
  file: string;
  sites: Site[];
  dependencies: string[];
  targets: Record<string, string>;
  bindings: { local: string; spec: string; imported: string }[];
  forwards: { name: string; original: string; spec?: string }[];
};

// Store compact locations and identifiers, never the entire JSX subtree.
export function collectSites(t: typeof ts, tree: ts.SourceFile) {
  const sites: Site[] = [];
  const line = (n: number) => tree.getLineAndCharacterOfPosition(n).line + 1;
  function record(
    n: ts.Node,
    kind: Site["kind"],
    name: string,
    keys: string[],
    props?: Site["props"],
  ) {
    sites.push({
      line: line(n.getStart(tree)),
      end: line(n.end),
      kind,
      name,
      keys,
      props,
    });
  }
  function visit(n: ts.Node) {
    if (t.isJsxSelfClosingElement(n) || t.isJsxOpeningElement(n)) {
      const attrs: Record<string, string> = Object.create(null);
      for (const a of n.attributes.properties) {
        if (!t.isJsxAttribute(a)) continue;
        const x = a.initializer;
        attrs[a.name.getText(tree)] =
          x && t.isJsxExpression(x) && x.expression
            ? (x.expression
                .getText(tree)
                .match(/^(?:[\w$]+\.)*([\w$]+)$/)?.[1] ?? "")
            : x && t.isStringLiteral(x) && /Key$/.test(a.name.getText(tree))
              ? "#" + x.text
              : "";
      }
      const unit =
        t.isJsxOpeningElement(n) &&
        line(n.parent.end) - line(n.getStart(tree)) <= 10
          ? n.parent
          : n;
      record(
        unit,
        "element",
        n.tagName.getText(tree),
        terms(unit.getText(tree).slice(0, 2000)),
        attrs,
      );
    } else if (
      t.isPropertyAssignment(n) ||
      t.isVariableDeclaration(n) ||
      t.isFunctionDeclaration(n) ||
      t.isMethodDeclaration(n)
    ) {
      const init =
        t.isVariableDeclaration(n) || t.isPropertyAssignment(n)
          ? n.initializer
          : n;
      if (init && n.name) {
        const name = n.name.getText(tree);
        if (
          t.isArrowFunction(init) ||
          t.isFunctionExpression(init) ||
          t.isMethodDeclaration(init) ||
          t.isFunctionDeclaration(init)
        ) {
          if (line(n.end) - line(n.getStart(tree)) <= 60)
            record(n, "callback", name, terms(n.getText(tree).slice(0, 3000)));
        } else if (t.isPropertyAssignment(n) && t.isStringLiteral(init))
          record(n, "field", name, terms(n.getText(tree)));
      }
    }
    t.forEachChild(n, visit);
  }
  visit(tree);
  return sites;
}

export function pathTerms(file: string) {
  const parts = file.replace(/\.[^.]+$/, "").split("/");
  if (parts.at(-1)?.toLowerCase() === "index") parts.pop();
  return terms(parts.slice(-3).join("/"));
}

type Match = { entry: Module; site: Site; score: number; role: string };
const aliases: Record<string, string> = {
  selection: "select",
  selected: "select",
  checkbox: "select",
  checked: "select",
  filtering: "filter",
  exclusion: "filter",
  summarize: "title",
  summary: "title",
  accessible: "aria",
  accessibility: "aria",
  instruction: "aria",

  placeholder: "input",
  field: "input",

  dropdown: "menu",
};
const concepts = (keys: string[]) => new Set(keys.map((k) => aliases[k] ?? k));
function requests(keys: Set<string>) {
  const roles = new Set<string>();
  for (const k of ["select", "menu", "title", "link", "filter", "input"])
    if (keys.has(k)) roles.add(k);
  if (keys.has("search") && !keys.has("title") && !keys.has("link")) {
    roles.add("input");
    roles.add("filter");
  }
  if (keys.has("filter")) roles.add("input");
  if (
    [
      "button",
      "click",
      "toggle",
      "save",
      "submit",
      "send",
      "delete",
      "change",
      "handler",
    ].some((k) => keys.has(k))
  )
    roles.add("event");
  return roles;
}

// Follow a component import through named re-exports. Prop values can be
// forwarded under a different name at each hop.
function propChain(start: Match, index: Map<string, Module>) {
  const queue = [start],
    seen = new Set<string>(),
    out: Match[] = [];
  while (queue.length && seen.size < 24) {
    const { entry, site, role, score } = queue.shift()!;
    const id = entry.file + ":" + site.line + ":" + site.name;
    if (seen.has(id)) continue;
    seen.add(id);
    if (site !== start.site) out.push({ entry, site, role, score });
    for (const [prop, value] of Object.entries(site.props ?? {})) {
      if (!value || value.startsWith("#")) continue;
      const local = entry.sites.find(
        (s) => s.kind === "callback" && s.name === value,
      );
      if (local) queue.push({ entry, site: local, score: score * 0.95, role });
      // Walk from a control to the parent supplying its event or state.
      for (const parent of index.values()) {
        for (const b of parent.bindings) {
          let target = index.get(parent.targets[b.spec]),
            name = b.imported;
          for (let i = 0; i < 4 && target && target !== entry; i++) {
            const edge = target.forwards.find((f) => f.name === name && f.spec);
            if (!edge?.spec) break;
            target = index.get(target.targets[edge.spec]);
            name = edge.original;
          }
          if (target !== entry) continue;
          for (const caller of parent.sites) {
            if (
              caller.name === b.local &&
              caller.props &&
              Object.hasOwn(caller.props, value)
            )
              queue.push({
                entry: parent,
                site: caller,
                score: score * 0.85,
                role,
              });
          }
        }
      }
      const binding = entry.bindings.find((b) => b.local === site.name);
      const child = binding && index.get(entry.targets[binding.spec]);
      if (child)
        for (const next of child.sites)
          if (next.props && Object.values(next.props).includes(prop))
            queue.push({ entry: child, site: next, score: score * 0.8, role });
    }
  }
  return out;
}

export function behaviorPlan(
  entries: Module[],
  query: string,
  changed: Set<string>,
  get: (f: string) => string[],
  budget: number,
  count: (s: string) => number,
) {
  const keys = concepts(terms(query)),
    roles = requests(keys);
  if (!roles.size) return;
  const index = new Map(entries.map((e) => [e.file, e]));
  const matches: Match[] = [];
  // A field named by an imported table's search key may have no filter yet.
  const fields = new Map<string, Set<string>>();
  if (roles.has("filter"))
    for (const e of entries)
      for (const site of e.sites) {
        const value = site.props?.searchKey;
        if (!value?.startsWith("#")) continue;
        for (const dep of e.dependencies) {
          const set = fields.get(dep) ?? new Set<string>();
          set.add(value.slice(1));
          fields.set(dep, set);
        }
      }
  for (const entry of entries) {
    if (
      /(?:^|\/)(__tests__|tests?|fixtures)\/|\.(test|spec|stories)\./i.test(
        entry.file,
      )
    )
      continue;
    const path = concepts(pathTerms(entry.file));
    const topic = [...path].filter((k) => keys.has(k)).length;
    for (const site of entry.sites) {
      const tag = terms(site.name),
        attrs = Object.keys(site.props ?? {}),
        body = concepts(site.keys);
      const hits = [...keys].filter((k) => body.has(k)).length;
      const strength = new Map<string, number>();
      const event = attrs.some((p) => /^on[A-Z]/.test(p));
      if (site.kind === "element") {
        if (event && (hits || topic))
          strength.set(
            "event",
            attrs.some((p) => terms(p).some((k) => keys.has(k))) ? 15 : 10,
          );
        if (attrs.includes("checked") || attrs.includes("aria-checked"))
          strength.set("select", event ? 12 : 8);
        if (tag.includes("menu") && tag.includes("trigger"))
          strength.set("menu", tag.includes("sub") ? 4 : 12);
        if (
          tag.includes("link") ||
          attrs.some((p) => p === "href" || p === "to")
        )
          strength.set("link", 10);
        if (
          tag.includes("title") ||
          tag.includes("summary") ||
          (/^h[1-6]$/.test(site.name) && body.has("title"))
        )
          strength.set(
            "title",
            attrs.some((p) => /^update[A-Z]/.test(p)) ||
              tag.includes("textarea") ||
              tag.includes("section") ||
              tag.includes("result")
              ? 3
              : 10,
          );
        if (
          attrs.some((p) => /searchPlaceholder|searchKey/.test(p)) ||
          (tag.includes("input") && body.has("search") && event)
        )
          strength.set("input", 11);
      }
      if (
        site.kind === "callback" &&
        !/^[A-Z]/.test(site.name) &&
        body.has("filter") &&
        (tag.includes("filter") || body.has("include") || body.has("match"))
      )
        strength.set(
          "filter",
          tag.includes("global") || body.has("search") || body.has("lower")
            ? 18
            : tag.includes("filter")
              ? 8
              : 4,
        );
      if (
        site.kind === "field" &&
        tag.includes("accessor") &&
        keys.has("filter")
      )
        strength.set(
          "filter",
          site.keys.some((k) => fields.get(entry.file)?.has(k)) ? 21 : 4,
        );
      for (const [role, weight] of strength) {
        if (!roles.has(role) || (!topic && !hits && !changed.has(entry.file)))
          continue;
        let score =
          weight +
          topic * 3 +
          Math.min(5, hits) * 2 +
          Number(changed.has(entry.file)) * 7;
        if (role === "input" && attrs.includes("searchPlaceholder")) score += 4;
        if (role === "title" && tag.length === 1 && site.keys.length === 1)
          score -= 7;
        if (!topic && !changed.has(entry.file)) score -= 4;
        if (keys.has("aria") && attrs.some((a) => a.startsWith("aria-")))
          score += 3;
        if (
          role === "title" &&
          keys.has("card") &&
          body.has("title") &&
          entry.sites.some((s) => s.keys.includes("draggable"))
        )
          score += 6;
        matches.push({ entry, site, role, score });
      }
    }
  }
  if (!matches.length) return;
  // Use one hop of graph support to prefer matches linked to other
  // implementations. Avoid treating a high-degree barrel as an owner.
  const neighbors = new Map<string, Set<string>>();
  for (const e of entries)
    for (const dep of e.dependencies) {
      for (const [a, b] of [
        [e.file, dep],
        [dep, e.file],
      ]) {
        if (!neighbors.has(a)) neighbors.set(a, new Set());
        neighbors.get(a)!.add(b);
      }
    }
  const anchors = new Set(
    matches.filter((m) => m.score >= 20).map((m) => m.entry.file),
  );
  for (const m of matches) {
    const peers = neighbors.get(m.entry.file);
    if (!peers) continue;
    const support = [...peers].filter((p) => anchors.has(p)).length;
    m.score += Math.min(3, (5 * support) / Math.sqrt(peers.size));
  }
  const byRole = new Map<string, Match[]>();
  for (const match of matches) {
    if (!byRole.has(match.role)) byRole.set(match.role, []);
    byRole.get(match.role)!.push(match);
  }
  const selected = new Map<string, Match[]>();
  function add(m: Match) {
    if (!selected.has(m.entry.file)) selected.set(m.entry.file, []);
    const bucket = selected.get(m.entry.file)!;
    if (!bucket.some((x) => x.site === m.site)) bucket.push(m);
  }
  // Reserve one implementation per role before considering alternatives.
  for (const group of byRole.values()) {
    group.sort((a, b) => b.score - a.score);
    if (group[0].score >= 15) add(group[0]);
  }
  if (!selected.size) return;
  const alternatives = [...byRole.values()].flatMap((group) =>
    group.filter((m) => m.score >= Math.max(14, group[0].score * 0.74)),
  );
  alternatives.sort((a, b) => b.score - a.score);
  for (const m of alternatives)
    if (selected.has(m.entry.file) || selected.size < 4) add(m);
  for (const items of [...selected.values()])
    for (const m of items.slice(0, 2)) {
      for (const other of propChain(m, index))
        if (selected.has(other.entry.file) || selected.size < 5) add(other);
    }
  if (
    selected.size < 2 &&
    ![...selected.values()].some((items) =>
      items.some((m) => m.site.kind === "callback"),
    )
  )
    return;
  const snippets = new Map<string, Set<number>>();
  let remaining = budget - 8;
  const focus = new Map<string, number[]>();
  let incomplete = [...roles].some(
    (role) =>
      !matches.some((m) => m.role === role && selected.has(m.entry.file)),
  );
  for (const [file, items] of selected) {
    const lines = get(file);
    const limit = Math.floor(remaining / (selected.size - snippets.size));
    let ids = new Set<number>(),
      used = 0;
    const attempt = (a: number, b: number) => {
      const next = new Set(ids);
      for (let i = Math.max(1, a); i <= Math.min(lines.length, b); i++)
        next.add(i);
      let prev = -1,
        text = "";
      for (const i of [...next].sort((a, b) => a - b)) {
        if (prev + 1 !== i)
          text += "// " + file + ":" + i + "-" + lines.length + "\n";
        text += lines[i - 1] + "\n";
        prev = i;
      }
      const cost = count(text);
      if (cost > limit) return false;
      used = cost;
      ids = next;
      return true;
    };
    for (const { site } of items.slice(0, 6))
      if (!attempt(site.line, site.end)) incomplete = true;
    if (!ids.size) {
      const start = items[0].site.line;
      for (const size of [9, 5, 2, 0]) if (attempt(start, start + size)) break;
      if (!ids.size) return;
    }
    for (const { site } of items.slice(0, 6))
      attempt(site.line - 1, site.end + 1);
    focus.set(
      file,
      [...ids].sort((a, b) => a - b),
    );
    for (const padding of [2, 5, 8])
      for (const { site } of items.slice(0, 6))
        attempt(site.line - padding, site.end + padding);
    snippets.set(file, ids);
    remaining -= used;
  }
  return {
    snippets,
    risk: incomplete ? "high" : "medium",
    // Previously sent padding can hide a new edit target. For a different
    // request restore the core locations, not every surrounding line.
    delta: (file: string, unseen: number[], newRequest = false) =>
      newRequest || unseen.some((n) => focus.get(file)!.includes(n))
        ? focus.get(file)!
        : [],
  };
}
