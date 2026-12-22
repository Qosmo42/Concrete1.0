import { strToU8, zipSync } from "fflate";
import { check } from "./checks";
import { caption, indexProject, pad, type Project } from "./model";
import { scopeText } from "./scopes";
import { renderClause } from "./render";

const escapeHTML = (text: string) => text.replaceAll("&", "&amp;").replaceAll("<", "&lt;")
  .replaceAll(">", "&gt;").replaceAll('"', "&quot;").replaceAll("'", "&#39;");
const fragment = (text: string) => escapeHTML(text).replace(/\r\n?|\n/g, "<br>");

export function documentView(project: Project) {
  const index = indexProject(project);
  return project.phases.map((p, pi) => ({
    title: caption(p), scope: p.scopeRules ? scopeText(p, project.entities) : p.scope, id: `${project.duty}-p${pi + 1}`, phase: p.id,
    mechanics: p.mechanics.map((m, mi) => ({
      id: `${project.duty}-p${pi + 1}-m${pad(mi + 1)}`, title: caption(m), scope: scopeText(m, project.entities),
      mechanic: m.id,
      clauses: m.clauses.map(c => ({
        number: index.get(c.id)!.number, name: c.name, body: renderClause(c, index), clause: c.id,
        code: c.kind === "text" && c.values.display === "宏与代码",
      })),
    })),
  }));
}

function codeBlock(text: string) {
  const fence = "~".repeat((text.match(/~{3,}/g) ?? []).reduce((n, s) => Math.max(n, s.length + 1), 3));
  return fence + "\n" + text + "\n" + fence;
}

export function markdown(project: Project, notes = false) {
  const lines = ["# " + project.name + " · 机制效果"];
  const index = indexProject(project);
  if (notes && project.source) lines.push("工程依据　" + project.source);
  for (const [pi, p] of documentView(project).entries()) {
    lines.push(`## P${pi + 1} · ${p.title}`);
    if (p.scope) lines.push(p.scope);
    for (const [mi, m] of p.mechanics.entries()) {
      lines.push(`### ${pad(mi + 1)} · ${m.title}`);
      if (m.scope) lines.push(m.scope);
      for (const row of m.clauses) {
        const heading = `${row.number} **${row.name}**`;
        lines.push(heading + (row.code ? "\n\n" + codeBlock(row.body) : "　" + row.body));
        const c = index.get(row.clause)!.c;
        if (!notes) continue;
        if (c.original !== undefined) lines.push("转写前原文\n\n" + codeBlock(c.original));
        if (c.evidence) lines.push("> 依据　" + c.evidence);
        if (c.gap) lines.push("> 待核　" + c.gap);
        if (c.impact) lines.push("> 影响　" + c.impact);
      }
      if (notes) {
        const source = project.phases[pi].mechanics[mi];
        if (source.source) lines.push("机制依据　" + source.source);
        for (const test of source.cases) {
          const from = index.get(test.source);
          const scene = typeof test.input === "number" ? test.input + " 人" : test.input;
          const expected = test.expected.map(row => (index.get(row.clause)?.number ?? "〔条款失效〕") + row.result);
          lines.push("人数判例　" + (from?.c.values.alias || "〔名单失效〕") + " · " + test.scope + " · " + scene + " → 预期" + expected.join("、"));
        }
        if (source.lesson) lines.push("写法　" + source.lesson);
        if (source.question) lines.push("现场　" + source.question);
        if (source.answer) lines.push("判读　" + source.answer);
      }
    }
  }
  return lines.join("\n\n") + "\n";
}

export function strategy(project: Project) {
  const error = check(project).find(i => i.level === "阻塞");
  if (error) throw Error(error.message);
  const nodes: Record<string, Record<string, string>> = {
    [project.duty]: { name: project.name, title: fragment(project.name) + " · 机制效果", short: project.short, type: project.type },
  };
  for (const p of documentView(project)) {
    nodes[p.id] = { title: fragment(p.title) };
    if (p.scope?.trim()) nodes[p.id + "-desc01"] = { content: "<p>" + fragment(p.scope) + "</p>" };
    for (const m of p.mechanics) {
      nodes[m.id] = { title: fragment(m.title) };
      const scope = m.scope ? `<p>${fragment(m.scope)}</p>` : "";
      const content = m.clauses.map(c => {
        const title = `<p>${c.number} <strong>${fragment(c.name)}</strong>`;
        return title + (c.code ? "</p><pre><code>" + escapeHTML(c.body) + "</code></pre>" : "　" + fragment(c.body) + "</p>");
      }).join("");
      nodes[m.id + "-desc01"] = { content: scope + content };
    }
  }
  return { schema_version: "1.0.0", nodes, tokens: { colors: {}, font_sizes: {} }, assets: {} };
}

export function candidate(project: Project) {
  return zipSync({
    "strategy.json": strToU8(JSON.stringify(strategy(project), null, 2) + "\n"),
    "guide.css": strToU8("/* MMW mechanism text • site typography */\n"),
    "assets/": new Uint8Array(),
  });
}
