import { scopeText } from "./scopes";
import { resolved } from "./bindings";
import { parseProject } from "./checks";
import { indexProject, type Clause, type Index, type Mechanic, type Project } from "./model";
import { fieldName, selectedTime } from "./parameters";
import { renderClause, timeText } from "./render";
import { parseRules, ruleProject, type RuleSelection } from "./rules";
import { compatibleFields } from "./transfer";
import { templates, timed, type Field } from "./templates";
import { describeGroup, groupFields, ruleGroup } from "./ruleGroups";

export type RuleSource = {
  id: string; group: string; label: string; project: Project;
  family?: string; summary?: string; aliases?: string; instance?: boolean;
  known?: RuleSelection["known"]; rulesOnly?: boolean; field?: string;
};

export function fileSource(input: unknown, filename: string): RuleSource {
  const rulesOnly = !!input && typeof input === "object" && "format" in input && input.format === "mmw.rules";
  const rules = rulesOnly ? parseRules(input) : undefined;
  const project = rules ? ruleProject(rules) : parseProject(input);
  return { id: "file", group: "文件", label: filename, project, rulesOnly, field: rules?.field, instance: rules?.instance, known: rulesOnly ? [] : undefined };
}

// 独立规则没有原来的阶段编号。占位来源只显示名称，避免把临时位置误认成目标引用。
export function displayIndex(project: Project, rulesOnly = false) {
  const index = indexProject(project);
  if (rulesOnly) {
    const local = project.phases[0].mechanics[0];
    for (const row of index.values()) if (row.m !== local) {
      row.path = "〔外部来源 · " + row.c.name + "〕";
      row.number = "";
    }
  }
  return index;
}

export function selectedField(c: Clause, field: string, index: Index) {
  const group = groupFields(c, field);
  if (group) return describeGroup(c, group);
  if (field === "timing") return timeText(c, index);
  if (field === "at" || field === "qualifier") return selectedTime(c, index);
  return resolved(c, index)[field];
}

export function availableTargets(c: Clause | undefined, source: Clause, key: string): Field[] {
  if (!c) return [];
  const list = [...templates[c.kind].fields];
  const group = ruleGroup(c.kind);
  if (group) list.push(group);
  if (timed(c.kind)) {
    list.unshift({ key: "timing", label: "时序关系" }, c.time.mode === "指定时点" ?
      { key: "at", label: "触发时点" } : { key: "qualifier", label: "事件限定" });
  }
  return list.filter(f => compatibleFields(source, c, f.key).includes(key))
    .sort((a, b) => Number(b.key === key) - Number(a.key === key));
}

export type RuleHit = {
  id: string; source: RuleSource; mechanic: Mechanic; path: string; search: string;
  choices: { id: string; clause: Clause; number: string; field?: string; label: string; text: string }[];
};

export function ruleHits(sources: RuleSource[], target?: Clause, field?: string): RuleHit[] {
  const hits: RuleHit[] = [];
  for (const source of sources) {
    const index = displayIndex(source.project, source.rulesOnly);
    const list = source.project.phases.flatMap(p => p.mechanics);
    for (const mechanic of source.rulesOnly ? list.slice(0, 1) : list) {
      if (!mechanic.clauses.length) continue;
      const choices: RuleHit["choices"] = [];
      const first = index.get(mechanic.clauses[0].id)!;
      for (const c of source.field ? mechanic.clauses.slice(0, 1) : mechanic.clauses) {
        const keys = field && target ? compatibleFields(c, target, field) : [source.field];
        for (const key of keys) {
          if (source.field && key !== source.field) continue;
          const group = ruleGroup(c.kind);
          const label = key && key === group?.key ? group.label : key === "timing" ? "时序关系" :
            key ? fieldName(c, key)! : templates[c.kind].title;
          const text = key ? selectedField(c, key, index) : renderClause(c, index);
          choices.push({
            id: c.id + ":" + (key ?? ""), clause: c, label, text, field: key, number: index.get(c.id)!.number,
          });
        }
      }
      if (!choices.length) continue;
      const path = source.rulesOnly ? source.group : first.path;
      const search = [source.label, source.family, source.summary, source.project.name, source.project.duty, first.p.title, scopeText(first.p, source.project.entities), mechanic.title, scopeText(mechanic, source.project.entities), path,
        ...choices.flatMap(item => [item.clause.name, item.label, templates[item.clause.kind].title, item.text])].join(" ").toLowerCase();
      hits.push({ id: source.id + ":" + mechanic.id, source, mechanic, choices, path, search });
    }
  }
  return hits;
}

// 一整句没有命中时，提供原句与实例库共有的词供作者挑选，不推断具体规则。
export function commonTerms(all: RuleHit[], query: string) {
  if (!query || !Intl.Segmenter) return [];
  const words = new Intl.Segmenter("zh-CN", { granularity: "word" }).segment(query.slice(0, 240));
  const unique = new Set([...words].filter(w => w.isWordLike && w.segment.length > 1 && /\p{L}/u.test(w.segment))
    .map(w => w.segment.toLowerCase()));
  const sources = all.filter(h => h.source.family);
  return [...unique].map(word => {
    const matches = sources.filter(h => h.search.includes(word));
    return { word, count: matches.length, title: matches.some(h => h.mechanic.title.includes(word)) };
  }).filter(item => item.count > 0)
    .sort((a, b) => Number(b.title) - Number(a.title) || a.count - b.count).slice(0, 6);
}

export function searchRules(all: RuleHit[], group: string, query: string) {
  const words = query.toLowerCase().trim().split(/\s+/u).filter(Boolean);
  const hits = all.filter(hit => {
    if (group && group !== hit.source.group) return false;
    const aliases = hit.source.aliases?.toLowerCase();
    return words.every(word => hit.search.includes(word) || aliases?.includes(word));
  });
  if (!words.length) return hits;
  // 例如「时空重现」也出现在前置机制的正文中。先列同名机制，其余结果保留来源顺序。
  const rank = (hit: RuleHit) => {
    const title = hit.mechanic.title.toLowerCase();
    if (words.includes(title)) return 3;
    if (words.some(word => title.includes(word))) return 2;
    if (hit.choices.some(o => words.some(word => o.clause.name.toLowerCase().includes(word)))) return 1;
    return 0;
  };
  return hits.map(hit => ({ hit, score: rank(hit) })).sort((a, b) => b.score - a.score).map(row => row.hit);
}
