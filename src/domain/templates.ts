import { key, type Clause, type Kind } from "./model";
import { comparisons } from "./calculations";

export type Field = {
  key: string; label: string; hint?: string; optional?: boolean; wide?: boolean;
  options?: readonly string[]; unit?: string; visible?: (v: Clause["values"]) => boolean;
};
type Template = { title: string; tip: string; section: string; fields: Field[] };
const line = (key: string, label: string, hint = "", optional = false): Field => ({ key, label, hint, optional });
const multi = (...args: Parameters<typeof line>): Field => ({ ...line(...args), wide: true });
const choice = (key: string, label: string, options: readonly string[]): Field => ({ key, label, options });
const measure = (key: string, label: string, unit: string, hint = ""): Field => ({ key, label, unit, hint });
const action = multi("action", "效果", "对全员各造成 1 次魔法伤害");
const alias = line("alias", "结果命名", "例如 本轮目标", true);
const ref = line("ref", "引用条款");
const scope = line("scope", "发生范围", "本轮、本次、首轮第 2 次…");
const branches = [multi("yes", "成立时", "由参与者分摊伤害"), multi("no", "否则", "向全员发动一次攻击", true)];
const shapes = ["圆形", "环形", "扇形", "直线"];
const whereShape = (field: Field, ...shapes: string[]): Field => ({ ...field, visible: v => shapes.includes(v.shape) });

export const templates: Record<Kind, Template> = {
  effect: {
    title: "触发效果", section: "2.2", tip: "说明谁引发了什么变化。时点不自动代表命中。",
    fields: [multi("condition", "触发条件", "满足时才发动", true), action, alias],
  },
  select: {
    title: "选取目标", section: "3.1", tip: "锁定只保留身份。排除先于排序，随机须有依据。",
    fields: [
      line("pool", "候选集合", "全员"),
      line("exclude", "排除名单", "本轮已有标记者", true),
      choice("method", "选取方式", ["选出", "锁定", "随机选出", "随机锁定"]),
      line("target", "选取规则与数量", "距霸王最近的 2 人"),
      line("limits", "分组、并列与缺额", "本组不重复，人数不足时不补选", true), alias,
    ],
  },
  record: {
    title: "记录取值", section: "4.1", tip: "保留指定时点的值。记录完整范围时包括原点、方向、形状与尺寸。",
    fields: [line("owner", "记录对象", "每名玩家"), line("value", "保存的值", "当前位置"), { ...alias, optional: false }],
  },
  repeat: {
    title: "重复判定", section: "6.2", tip: "次数包含首次。多轮用逗号分开，每轮从各自的首次判定起算。",
    fields: [measure("interval", "判定间隔", "秒", "2"), line("counts", "每轮次数", "5，6，7"),
      multi("action", "每次判定时", "选出此时在塔内的全体玩家"), alias],
  },
  count: {
    title: "人数判定", section: "7.4", tip: "按名单中的不同玩家计数。空名单是 0 人，未执行时没有名单。",
    fields: [{ ...ref, label: "名单来源" }, scope, choice("compare", "人数条件", comparisons),
      measure("threshold", "人数", "人", "1"), ...branches],
  },
  branch: {
    title: "条件分支", section: "6.2", tip: "否则只接本层条件。可以同时成立的两项分别写。",
    fields: [multi("condition", "判定条件", "该彗星未被其他彗星遮挡"), ...branches],
  },
  object: {
    title: "生成对象", section: "3.3", tip: "同名物体各有身份。指明初值、失效或重置条件。",
    fields: [line("place", "生成位置", "场心"), line("object", "数量与对象", "1 座半径 4 米的塔"), alias,
      multi("life", "属性与存续", "各自记录接触次数，初值为 0", true)],
  },
  area: {
    title: "范围攻击", section: "5.1", tip: "扇形用完整开角，直线用全宽。图示以所填方向为上方。",
    fields: [line("origin", "原点", "场心"), choice("shape", "范围形状", shapes),
      whereShape(line("direction", "朝向", "正北"), "扇形", "直线"),
      whereShape(measure("radius", "半径", "米"), "圆形", "扇形"),
      whereShape(measure("inner", "内半径", "米"), "环形"),
      whereShape(measure("outer", "外半径", "米"), "环形"),
      whereShape(measure("angle", "完整开角", "度"), "扇形"),
      whereShape(measure("width", "全宽", "米"), "直线"),
      whereShape(measure("length", "长度", "米"), "直线"),
      multi("action", "范围内的效果", "由范围内的玩家分摊伤害")],
  },
  contact: {
    title: "空间接触", section: "5.2", tip: "进入和持续在内分开判定。移除、传送和触碰各自有触发条件。",
    fields: [line("actor", "对象", "玩家"), choice("event", "空间关系", ["进入", "离开", "位于", "首次接触", "开始接触", "持续接触"]),
      line("region", "区域或对象", "该传送区"), action],
  },
  input: {
    title: "行动响应", section: "2.4", tip: "区分指令、受理与实际行动。强制位移不会产生移动输入。",
    fields: [line("actor", "行动者", "持有者"), choice("event", "监听事件", [
      "发出移动指令", "移动指令被受理", "维持移动输入", "改变输入方向", "结束输入", "开始步行", "停止步行", "转向",
      "请求使用技能", "开始咏唱", "完成咏唱", "中断咏唱", "行动生效", "被强制位移", "到达终点",
    ]), line("cause", "方向、来源或限制", "未处于滑行中", true), action],
  },
  status: {
    title: "状态属性", section: "7.3", tip: "指明来源和持有者，区分附加、持续限制、到期及提前解除。",
    fields: [line("actor", "持有者", "霸王"), choice("op", "改变方式", ["获得", "被附加", "失去", "解除"]),
      line("amount", "层数说明", "1 层", true), line("status", "状态名", "增伤"),
      line("duration", "持续时间或终点", "持续 10 秒", true), multi("behavior", "属性或触发效果", "每层使造成的伤害提高 10%", true)],
  },
  vision: {
    title: "观察与视野", section: "5.4", tip: "只改变信号的可见性。看不见不代表对象或状态已消失。",
    fields: [line("actor", "观察者", "全员"), line("signal", "信号", "自身的状态图标"),
      choice("visibility", "可见性", ["可见", "不可见", "限制可见距离"]), line("limit", "距离或例外", "仅限 5 米内", true)],
  },
  read: {
    title: "读取结果", section: "4.2", tip: "明确哪一次判定、哪一个值。读取不会再次发动原效果。",
    fields: [ref, scope, line("value", "读取内容", "记录的范围"), action],
  },
  reuse: {
    title: "复用规则", section: "4.3", tip: "在当前上下文执行一次效果体。只覆盖指定参数，不复制外部触发时点。",
    fields: [ref, line("overrides", "本次参数变更", "将次数改为 6 次", true)],
  },
  see: {
    title: "同一事件", section: "4.3", tip: "仅定位已发生的事件，不增加判定。",
    fields: [ref, scope],
  },
  text: {
    title: "原文条款", section: "2.2", tip: "保留已有中文及空白。手写编号不会自动追踪重排。",
    fields: [choice("display", "原文排版", ["普通条文", "宏与代码"]), multi("text", "条款原文", "粘贴不含本条编号的完整条文。")],
  },
};

export const timed = (kind: Kind) => kind !== "text" && kind !== "see";

export function newClause(kind: Kind, name = templates[kind].title, id: string = key()): Clause {
  const fields = templates[kind].fields;
  const values = Object.fromEntries(fields.map(f => [f.key, f.options?.[0] ?? ""]));
  return {
    id, name, kind, values, time: { mode: "指定时点", at: "", ref: "", seconds: "", qualifier: "" },
    evidence: "", gap: "", impact: "", bindings: [],
    output: kind === "select" || kind === "repeat" ? "名单" : kind === "object" ? "对象" : "其他",
  };
}

// 转写保留引用目标的身份和原始字句，参数由作者填写。
export function transcribe(source: Clause, kind: Kind): Clause {
  const { name, id, evidence, gap, impact } = source;
  const next = { ...newClause(kind, name, id), evidence, gap, impact };
  const title = source.mentions?.filter(m => m.field === "name");
  if (title?.length) next.mentions = structuredClone(title);
  if (kind === "text" && source.original !== undefined) {
    next.values.text = source.original;
    return next;
  }
  if (kind === "text" || source.kind !== "text" || source.values.display !== "普通条文" || !source.values.text.trim()) {
    throw Error("仅能转写有内容且排版为「普通条文」的原文。");
  }
  return { ...next, original: source.values.text };
}
