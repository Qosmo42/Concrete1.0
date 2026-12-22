import { inventory, type InventoryEntry } from "./inventory";
import { basis } from "./primitives";
import { sections } from "./steps";
import { concepts, describeWord } from "./words";

function table(header: string[], rows: string[][]) {
  const line = (cells: string[]) => "| " + cells.map(cell => cell.replaceAll("|", "\\|").replaceAll("\n", " ")).join(" | ") + " |";
  return [line(header), line(header.map(() => "---")), ...rows.map(line)].join("\n");
}

function definitions(rows: InventoryEntry[]) {
  return table(["入口", "工程键", "层次", "操作与参数", "v0.2 小节"], rows.map(r =>
    [r.name, r.id, r.group, r.explanation, r.section ?? ""]));
}

export function conceptReport() {
  const entries = inventory();
  const words = entries.filter(e => e.kind === "词条");
  const combinations = words.filter(e => e.composed);
  const terminal = words.filter(e => !e.composed);
  const menus = new Set(words.map(e => e.name));
  const inner = [...concepts.values()].filter(n => !menus.has(n.value));
  const totals = (items: InventoryEntry[]) => items.reduce((sum, item) => sum + item.sources.length, 0);
  const groups = (["条款操作", "总句操作", "句型"] as const).map(kind => ({
    kind, rows: entries.filter(e => e.kind === kind),
  }));
  const glossary = new Map<string, string[]>();
  for (const [name, section] of Object.entries(sections)) {
    if (!glossary.has(section)) glossary.set(section, []);
    glossary.get(section)!.push(name);
  }
  const summary = table(["对象", "入口数", "多步组合", "单步操作", "参数栏"], groups.map(({ kind, rows }) => {
    const multi = rows.filter(row => row.composed).length;
    return [kind, rows.length, multi, rows.length - multi, totals(rows)].map(String);
  }));
  return [
    "# 机制工坊 · 基础概念逐项审查",
    "在「写作指南 → 词条与操作」按名字、工程键或参数检索。在条款的「基础组成 → 词条与操作」可直接选中要改的一栏。查「外」可以只更换塔的内外关系。查「按区域筛选」可以替换整项筛选规则。先看按钮标明的参数路径，再决定要换哪一层。",
    "## 范围与读法",
    `合并同字选项后，共 ${words.length} 个公开词条，共有 ${totals(words)} 处来源记录，包含词表、选项、单位、默认值和判例。其中 ${combinations.length} 个可展开为基础取值、关系或同义写法。其余 ${terminal.length} 个逐项给出保留理由，包含专名、单位、连接和表述。另有 ${inner.length} 个只在组合内部用到的分量，附在文末。`,
    `其中 ${words.filter(w => w.preset).length} 个常用词能直接预填操作。列表中其他组合沿用所在栏的取值限制。「拆开调整」可改一个分量，其余分量保持原值。「查看组成」表示当前选项没有只改一个分量的合法替代，可以更换整个选项。自定义名字与绑定的 ID 始终优先，禁止从名字推导未写明的战斗事实。`,
    summary,
    "单步指调用一个操作且不内嵌其他操作。单步仍可有多个参数，参数还可引用组合。多步的嵌套表示取值或作用的关系。要确定实际先后、并行和结算条件，请读取时序和连接词。小节给出本工具的归类依据，指向《FF14 副本机制效果文本规范 v0.2》。",
    "只审查编辑器内置的机制用词与操作。副本名、作者笔记、原始资料、用户自建实体和自填数值不纳入词条计数。完整实例与原文见同包《通用实例与复核》。工程内仍以原始文字或 ID 为准，结构导出仅用于检查。",
    "## 组合词条",
    table(["词条", "组合依据", "拆到基础取值", "可预填的操作", "出现位置"], combinations.map(row =>
      [row.name, row.group, row.explanation, row.preset || "随栏选择", row.sources.join("、")])),
    "## 基础取值、专名与表述",
    table(["词条", "用途", "保留理由", "v0.2 小节", "出现位置"], terminal.map(row =>
      [row.name, row.group, row.explanation, row.section ?? "", row.sources.join("、")])),
    ...groups.flatMap(({ kind, rows }) => ["## " + kind, definitions(rows)]),
    "## 内部用到的取值和组合",
    "这里只列未作为公开选项的分量。拆开后可看到它们在上层结构中的作用。专名、计数单位和语法标记不自动生成实体。",
    table(["分量", "用途", "组成或保留理由", "v0.2 小节"], inner.map(node => {
      const leaf = basis.get(node.value);
      return [node.value, node.name, leaf?.reason ?? describeWord(node), leaf?.section ?? ""];
    })),
    "## 操作所用的基础关系",
    table(["v0.2 小节", "关系或操作"], [...glossary].map(([section, names]) => [section, names.join("、")])),
  ].join("\n\n") + "\n";
}
