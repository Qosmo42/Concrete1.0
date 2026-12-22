import { actionLinks, countResults, entityKinds, modes, outputs, unavailableCounts, type Clause } from "../model";
import { operations, optionsFor, type Operation } from "../operations";
import { joinsFor } from "../parameters";
import { scopePatterns } from "../scopes";
import { templates, timed } from "../templates";
import { combinationFor, wordChoices } from "../wordCombinations";
import { vocab, vocabularyFor, type Vocabulary } from "../vocabulary";
import { clausePlans, describePlan, operationPlans, scopePlans } from "./plans";
import { basis } from "./primitives";
import { composition, sections, type Step } from "./steps";
import { concepts, describeWord } from "./words";

export const vocabularyNames: Record<Vocabulary, string> = {
  collections: "成组对象", destinations: "终点与关联项", targets: "对象与区域",
  people: "承受者", actors: "主体", objects: "对象", places: "地点", regions: "区域", directions: "方向",
  statuses: "状态名", times: "时点", values: "记录值", positions: "相对位置", members: "候选玩家",
  relations: "所属关系", labels: "标识", events: "事件", scenes: "场地", quantities: "数值来源",
  skills: "技能名", anchors: "基准", pools: "候选集合", excludes: "排除集合", signals: "信号",
  qualifiers: "事件限定", scope: "发生范围", read: "读取", limits: "选取限制",
  terminations: "终止条件", aliases: "结果名", states: "状态条件",
};

export type InventoryEntry = {
  kind: "词条" | "条款操作" | "总句操作" | "句型";
  id: string; name: string; group: string; explanation: string; sources: string[];
  composed: boolean; section?: string; keywords?: string[]; preset?: string;
};

function operationLabel(key: string, item: Operation) {
  return item.name + " (" + key + ")";
}

// 常用菜单按栏位精简。检索时，能生成同一类结果的组合也可以借用。
const playerWords = new Set([...vocab.members, ...vocab.pools, ...vocab.excludes, "其他玩家"]);
export function fitsWord(words: Vocabulary, name: string, allowed: string[], baseOnly = false) {
  if (vocab[words].includes(name)) return wordChoices([name], allowed, undefined, baseOnly).length > 0;
  const preset = combinationFor(name, allowed);
  if (!preset || baseOnly) return false;
  if (preset.op === "sumValue") return words === "values" || words === "quantities";
  if (preset.op === "counted") return words === "pools";
  if (preset.op === "selectedObject") return ["objects", "collections", "targets", "actors", "anchors", "destinations", "regions"].includes(words);
  if (["objectLocation", "actorLocation", "relativeLocation"].includes(preset.op)) {
    return ["places", "positions", "destinations", "anchors"].includes(words);
  }
  return playerWords.has(name) && ["members", "pools", "people", "excludes", "actors", "destinations"].includes(words);
}

export function compatibleSlots(c: Clause, row: InventoryEntry) {
  if (row.kind === "总句操作" || row.kind === "句型") return [];
  const fields = templates[c.kind].fields.filter(f => !f.visible || f.visible(c.values));
  if (timed(c.kind)) fields.unshift(c.time.mode === "指定时点" ?
    { key: "at", label: "触发时点" } : { key: "qualifier", label: "事件限定" });
  return fields.filter(({ key, options }) => {
    const ids = optionsFor(c, key);
    if (row.kind === "条款操作") return ids.includes(row.id);
    const words = vocabularyFor(c, key);
    if (options) return options.includes(row.name);
    return words && words !== "aliases" && fitsWord(words, row.name, ids);
  });
}

export function inventory(): InventoryEntry[] {
  const terms = new Map<string, Set<string>>();
  function collect(source: string, words: readonly string[]) {
    for (const word of words) {
      if (!word) continue;
      if (!terms.has(word)) terms.set(word, new Set());
      terms.get(word)!.add(source);
    }
  }
  for (const [k, list] of Object.entries(vocab)) collect(vocabularyNames[k as Vocabulary] + "词表", list);
  const formulas: InventoryEntry[] = [];
  function formula(kind: InventoryEntry["kind"], id: string, name: string, plan: Step, fields: Record<string, { label: string; options?: readonly string[] }>) {
    const composed = composition(plan);
    formulas.push({ kind, id, name, composed, group: composed ? "多步组合" : "单步操作",
      explanation: describePlan(plan, key => fields[key].label), sources: Object.values(fields).map(f => f.label),
      section: sections[plan.basic], keywords: Object.values(fields).flatMap(f => f.options ?? []) });
  }
  for (const { kind, items, plans } of [
    { kind: "条款操作", items: operations, plans: operationPlans },
    { kind: "总句操作", items: scopePatterns, plans: scopePlans },
  ] as const) {
    for (const [id, item] of Object.entries(items)) {
      formula(kind, id, item.name, plans[id], item.fields);
      for (const f of Object.values(item.fields)) {
        collect(operationLabel(id, item) + " / " + f.label,
          f.type === "choice" ? f.options : [f.type === "term" ? f.initial : f.unit]);
      }
    }
  }
  for (const [id, t] of Object.entries(templates)) {
    formula("句型", id, t.title, clausePlans[id], Object.fromEntries(t.fields.map(f => [f.key, f])));
    for (const f of t.fields) collect(t.title + " / " + f.label, f.options ?? [f.unit ?? ""]);
  }
  collect("时序", modes);
  collect("输出", outputs);
  collect("实体类型", entityKinds);
  collect("动作连接", actionLinks);
  collect("条件连接", joinsFor("condition"));
  collect("判例人数", unavailableCounts);
  collect("判例结果", countResults);
  const entries: InventoryEntry[] = [];
  const ids = Object.keys(operations);
  for (const [name, sources] of terms) {
    const node = concepts.get(name);
    if (!node) throw Error("词条未审查 " + name + " · " + [...sources].join("、"));
    const base = basis.get(name);
    const choice = combinationFor(name, ids);
    entries.push({ kind: "词条", name, id: name, group: node.name, composed: !!node.parts.length,
      explanation: base?.reason ?? describeWord(node), sources: [...sources], section: base?.section,
      preset: choice && operations[choice.op].name });
  }
  return [...entries, ...formulas];
}
