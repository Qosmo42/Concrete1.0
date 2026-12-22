import { type WordForm, spell } from "./form";
import { participants } from "./participants";
import { temporal } from "./time";
import { effects } from "./effects";
import { spatialWords } from "./space";
import { reading } from "./reading";
import { basis } from "./primitives";

export type WordNode = { value: string; name: string; parts: { role: string; node: WordNode }[] };

function indexWords() {
  const forms = new Map<string, WordForm>();
  for (const form of [...participants, ...temporal, ...spatialWords, ...effects, ...reading]) {
    const word = spell(form);
    if (forms.has(word) || basis.has(word)) throw Error("词条有多个定义 " + word);
    forms.set(word, form);
  }
  const nodes = new Map<string, WordNode>();
  const visiting = new Set<string>();
  function resolve(word: string): WordNode {
    const found = nodes.get(word);
    if (found) return found;
    if (visiting.has(word)) throw Error("词条循环引用 " + [...visiting, word].join(" → "));
    const form = forms.get(word);
    const item = form ?? basis.get(word);
    if (!item) throw Error("词条缺少定义 " + [...visiting, word].join(" → "));
    visiting.add(word);
    const parts = (form?.parts ?? []).map(({ role, value }) => ({ role, node: resolve(value) }));
    const node = { value: word, name: item.name, parts };
    visiting.delete(word);
    nodes.set(word, node);
    return node;
  }
  for (const word of [...basis.keys(), ...forms.keys()]) resolve(word);
  return nodes;
}

export const concepts: ReadonlyMap<string, WordNode> = indexWords();

export function describeWord(node: WordNode): string {
  if (!node.parts.length) return node.value;
  return node.parts.map(({ role, node: child }) => role + "＝" +
    (child.parts.length ? "（" + describeWord(child) + "）" : child.value)).join("、");
}

export type Dimension = { label: string; value: string; alternatives: { label: string; value: string }[] };
type Slot = { role: string; value: string };
type Peer = { word: string; value: string };

// 在省略默认限定的选项之间补齐相同的维度。不把同名手写内容当作快捷项。
function slots(value: string, options: readonly string[]): Slot[] {
  const axes = (...pairs: [string, string][]) => pairs.map(([role, value]) => ({ role, value }));
  const node = concepts.get(value);
  if (!node) return [];
  const [left, right] = node.parts.map(part => part.node.value);
  if (node.parts.length === 2 && ["当前", "当时", "记录", "初始", "锁定", "最大"].includes(left) &&
      ["位置", "面向", "范围", "身份", "HP", "层数", "基础值", "有效值", "方向"].includes(right)) {
    return axes(["取样或基准", left], ["属性", right]);
  }
  if (node.parts.length === 2 && ["正在", "未在", "未处于"].includes(left) && node.parts[1].role === "行动") {
    return axes(["是否正在进行", left === "正在" ? "是" : "否"], ["行动", right]);
  }
  const event = /^(本|该|上|上一|下|下一|首|末|每|最近一|最后一|对应一)(次|轮|击|组|批)$/.exec(value);
  if (event && options.some(other => ["上一轮", "上一次", "上次", "下次", "最近一次"].includes(other))) {
    const order: Record<string, string> = { 本: "当前", 该: "所指", 上: "前一", 上一: "前一", 下: "后一", 下一: "后一",
      首: "首个", 末: "末个", 每: "每个", 最近一: "最近", 最后一: "最后", 对应一: "对应" };
    return axes(["取样", order[event[1]]], ["单位", event[2]]);
  }
  if (options.some(word => ["随机选出", "随机锁定", "随机抓取"].includes(word)) &&
      ["选出", "锁定", "抓取", "随机选出", "随机锁定", "随机抓取"].includes(value)) {
    return axes(["取法", value.startsWith("随机") ? "随机" : "未指定"], ["行动", value.replace(/^随机/, "")]);
  }
  if (options.includes("全员") && /^(全员|(?:非)?(?:防护|治疗|进攻)玩家)$/.test(value)) {
    const role = value === "全员" ? "全部" : value.replace(/^非/, "").replace(/玩家$/, "");
    return axes(["范围", value.startsWith("非") ? "排除" : "包含"], ["职能", role], ["对象", "玩家"]);
  }
  if (options.includes("非防护") && /^非?(防护|治疗|进攻)(玩家)?$/.test(value)) {
    return axes(["范围", value.startsWith("非") ? "排除" : "包含"], ["职能", value.replace(/^非/, "")]);
  }
  if (options.includes("物理打击") && /^(物理(打击|突刺|斩击)?|魔法|特殊|未指定)$/.test(value)) {
    return axes(["类型", value.slice(0, 2) === "物理" ? "物理" : value], ["方式", value.slice(0, 2) === "物理" && value.slice(2) || "未指定"]);
  }
  if (options.includes("分摊") && (value === "均分" || value === "分摊")) {
    return axes(["动作", "分摊"], ["份额", value === "均分" ? "等份" : "未指定"]);
  }
  for (const [positive, negative] of [
    ["持有", "未持有"], ["属于", "不属于"], ["为", "不为"], ["满足", "不满足"], ["带有", "未带有"],
    ["相邻", "不相邻"], ["命中", "未命中"], ["接触", "未接触"], ["位于", "未位于"], ["初始", "非初始"],
  ]) {
    if ((value === positive || value === negative) && options.includes(positive) && options.includes(negative)) {
      return axes(["判断", value === positive ? "是" : "否"], ["条件", positive]);
    }
  }
  return node.parts.map(p => ({ role: p.role, value: p.node.value }));
}

export function dimensions(value: string, options: readonly string[]): Dimension[] {
  if (!options.includes(value)) return [];
  function visit(current: string, choices: Peer[], depth: number): Dimension[] {
    const values = choices.map(p => p.value);
    const read = (word: string) => depth ? concepts.get(word)?.parts.map(p => ({ role: p.role, value: p.node.value })) ?? [] : slots(word, values);
    const active = read(current);
    if (!active.length) return [];
    const peers = choices.map(p => ({ ...p, parts: read(p.value) })).filter(p =>
      p.parts.length === active.length && p.parts.every((s, i) => s.role === active[i].role));
    return active.flatMap(({ role, value }, i) => {
      const candidates = new Map<string, string>();
      for (const p of peers) {
        if (p.parts.some((s, j) => j !== i && s.value !== active[j].value)) continue;
        const v = p.parts[i].value;
        if (!candidates.has(v) || p.value === current) candidates.set(v, p.word);
      }
      const nested = visit(value, [...candidates].map(([value, word]) => ({ value, word })), depth + 1);
      const alternatives = [...candidates].map(([label, value]) => ({ label, value }));
      const own = { label: role, value, alternatives };
      if (!nested.length) return [own];
      // 子项结构不同时（如持续至「死亡」和「本轮结束」）仍允许整段更换，外层保持不变。
      const covered = new Set(nested.flatMap(n => n.alternatives.map(a => a.value)));
      return alternatives.some(a => !covered.has(a.value)) ? [own, ...nested] : nested;
    });
  }
  const result = visit(value, options.map(word => ({ word, value: word })), 0);
  const counts = new Map<string, number>();
  return result.map(item => {
    const order = (counts.get(item.label) ?? 0) + 1;
    counts.set(item.label, order);
    return order === 1 ? item : { ...item, label: item.label + "（第 " + order + " 项）" };
  });
}
