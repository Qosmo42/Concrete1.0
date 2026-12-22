import { scopeArguments, scopeInputs } from "./scopeInputs";
import { operations } from "./operations";
import { operationPlans, planFields, scopePlans } from "./concepts/plans";
import { isShortName, type Entity, type Project, type ScopeRule } from "./model";
import { entityTypes } from "./entityTypes";
import { choice, chinese, num, op, term, type Operation } from "./operationSpec";
import { countFields, countText } from "./headcounts";
import { activeParameter, argumentProblem } from "./parameters";
import { vocab } from "./vocabulary";

const object = term("对象", "objects", "塔");
const subject = term("发生事件", "events", "攻击");
const action = term("技能", "skills", "全体攻击");
const n = num("数量", "人");
const topic = (name: string) => choice(name, "指向", "分配", "数量", "朝向", "次序", "位置", "目标", "判定", "取值", "属性", "范围", "持续时间", "起点", "终点");
const role = choice("职能", "治疗", "防护", "进攻", "非防护", "非治疗", "非进攻");
const prefix = choice("适用性", "本例只判", "本例只追踪", "下列条款只判", "下列条款仅追踪", "只判", "仅列");

export const scopePatterns: Record<string, Operation> = {
  capacity: op("每个对象的参与人数", { prefix, object, compare: choice("人数要求", "恰有", "至少有", "至多有", "不足", "超过"), n,
    action: choice("交互", "承接", "参与", "命中", "接触", "进入", "离开") },
    a => a.prefix + "每" + a.object + a.compare + " " + a.n + " 人" + a.action + "的现场。"),
  party: op("队伍人数与职能", { total: num("总人数", "人", "8"), n, role },
    a => "本例按全员 " + a.total + " 人、含 " + a.n + " 名" + a.role + "判读。"),
  perObject: op("每个对象追踪两项属性", { prefix, unit: choice("单位", "座", "块", "个", "条", "名", "颗", "把"), object,
    left: topic("属性一"), right: topic("属性二") }, a => a.prefix + "每" + a.unit + a.object + "的" + a.left + "与" + a.right + "。"),
  ties: op("排序并列处理", { basis: choice("依据", "距离", "仇恨", "当前 HP", "出现时间", "剩余时间", "层数"),
    rule: choice("并列约定", "无并列", "并列时随机选取", "并列时全部选取", "并列时按仇恨决定", "不处理并列") },
    a => a.basis + "排序" + a.rule + "。"),
  route: op("对象排列、行动次序和局部效果", { prefix, collection: term("布局对象", "objects", "标记"), subject, object,
    result: choice("效果", "近身打击", "范围攻击", "击退", "伤害", "分摊", "激活", "接触判定") },
    a => a.prefix + a.collection + "排列、" + a.subject + "次序与" + a.object + "的" + a.result + "。"),
  firstRounds: op("限定前几轮的两项事件", { prefix, rounds: num("轮数", "轮", "3"), subject, left: topic("事件属性"), action,
    result: term("条件事件", "events", "命中") },
    a => a.prefix + "前" + chinese(a.rounds) + "轮的" + a.subject + a.left + "和" + a.action + a.result + "条件。"),
  transition: op("状态变化和交互结果", { prefix, state: choice("状态变化", "转化", "解除", "传递", "到期", "消耗", "叠加"),
    event: choice("事件", "断线", "接触", "命中", "离开", "到期", "移动", "消失"), verb: choice("后果", "留", "生成", "移除", "激活", "转移"), object },
    a => a.prefix + "状态" + a.state + "和" + a.event + a.verb + a.object + "。"),
  revision: op("版本与同时争用", { subject, part: choice("调整项", "基准点", "距离", "方向", "取值", "人数", "优先级", "时间"),
    version: choice("规则版本", "调整后", "调整前"), conflict: choice("并发", "无同时争用", "有同时争用", "无并列", "无重复触发"),
    event: term("判定事件", "events", "接触") },
    a => "本例采用" + a.subject + a.part + a.version + "的规则，只处理" + a.conflict + "的" + a.event + "。"),
  eligible: op("限定参与者资格", { relation: choice("资格", "持有", "未持有", "满足", "不满足"),
    condition: choice("前提", "可激活档数", "指定状态", "有效标记", "对应属性", "参与条件", "指定层数") },
    a => "限" + a.relation + a.condition + "的玩家。"),
  quota: op("触发条件与人数分支", { prefix, effect: choice("触发效果", "全屏", "分摊", "击退", "爆炸", "激活", "解除"),
    branch: choice("人数分支", "超员", "足额", "缺员", "无人", "单人", "多人", "人数"), ...countFields("branch"),
    list: choice("取值", "掉档名单", "激活名单", "承接名单", "命中名单", "点名名单", "分摊名单", "目标选择") },
    a => a.prefix + a.effect + "条件与" + countText(a, "branch") + "时的" + a.list + "。"),
  occurrence: op("限定发生次序与关注内容", { prefix, number: num("序号", "次", "3"), unit: choice("单位", "次", "轮", "批", "组", "击"),
    trigger: term("前置技能", "skills", "范围攻击"), action, property: choice("内容", "伤害公式", "目标选取", "生效条件", "发动次数", "范围", "时间间隔") },
    a => a.prefix + "第" + chinese(a.number, true) + a.unit + a.trigger + "的" + a.action + a.property + "。"),
  interval: op("指定连续轮次", { prefix, start: num("起始轮", "轮"), end: num("结束轮", "轮", "3"), subject, property: topic("关注项") },
    a => a.prefix + "第 " + a.start + " 至 " + a.end + " 轮的" + a.subject + a.property + "。"),
  members: op("限定状态持有者", { pool: term("人群", "people", "玩家"), status: term("状态", "statuses", "标记"),
    kind: choice("要求", "持有", "未持有") },
    a => "仅考虑" + a.kind + "「" + a.status + "」的" + a.pool + "。"),
};

export function newScopeRule(op: string): ScopeRule {
  if (!Object.hasOwn(scopePatterns, op)) throw Error("未知的总句条件。");
  return { op, args: Object.fromEntries(Object.entries(scopePatterns[op].fields).filter(([, s]) => !s.optional).map(([k, s]) => [k, s.initial])) };
}

type Scoped = { scope?: string; scopeRules?: ScopeRule[] };
export function scopeEntityIds(rules?: ScopeRule[]) {
  return [...scopeArguments(rules)].flatMap(arg => typeof arg === "string" ? [] : [arg.entity]);
}

export function scopeUses(project: Project, id: string) {
  return project.phases.flatMap(phase => [phase, ...phase.mechanics])
    .filter(row => scopeEntityIds(row.scopeRules).includes(id));
}

export function mapScope(rules: ScopeRule[] | undefined, ids: Map<string, string>, renamed?: Set<string>) {
  return rules?.map(row => {
    const copy = structuredClone(row);
    for (const value of scopeArguments([copy])) if (typeof value !== "string") {
      const id = ids.get(value.entity);
      if (!id) throw Error("总句有尚未绑定的实体。");
      if (renamed?.has(value.entity)) delete value.short;
      value.entity = id;
    }
    return copy;
  });
}

export function renderScope(rules?: ScopeRule[], entities?: Entity[]) {
  function render({ op, args, inputs }: ScopeRule, nested: boolean): string {
    const spec = (nested ? operations : scopePatterns)[op];
    const words: Record<string, string> = {};
    const sources: Record<string, "组合"> = {};
    for (const k of planFields((nested ? operationPlans : scopePlans)[op])) {
      if (inputs?.[k]) {
        words[k] = render(inputs[k], true);
        sources[k] = "组合";
        continue;
      }
      if (!activeParameter({ args }, spec.fields[k])) continue;
      const v = args[k] ?? spec.fields[k].initial;
      words[k] = typeof v === "string" ? v || "〔" + spec.fields[k].label + "〕" :
        v.short ?? entities?.find(e => e.id === v.entity)?.name ?? "〔缺少实体〕";
    }
    return spec.write(words, undefined, sources);
  }
  return rules?.map(row => render(row, false)).join("") ?? "";
}

export function scopeText(item: Scoped, entities?: Entity[]) {
  return [item.scope, renderScope(item.scopeRules, entities)].filter(Boolean).join("\n");
}

export function assertScopes(item: Scoped, directory: Map<string, Entity>) {
  function validate({ op, args, inputs = {} }: ScopeRule, nested: boolean) {
    const registry = nested ? operations : scopePatterns;
    if (!Object.hasOwn(registry, op)) throw Error("总句含未知的条件类型。");
    const { fields, name } = registry[op];
    if ([...Object.keys(args), ...Object.keys(inputs)].some(key => !Object.hasOwn(fields, key))) {
      throw Error("总句「" + name + "」含未定义的参数。");
    }
    for (const [key, spec] of Object.entries(fields)) {
      if (Object.hasOwn(inputs, key)) {
        if (Object.hasOwn(args, key) || !scopeInputs(spec).includes(inputs[key].op)) throw Error("总句「" + name + "」的「" + spec.label + "」组合无效。");
        validate(inputs[key], true);
        continue;
      }
      if (spec.optional && !Object.hasOwn(args, key)) continue;
      const value = args[key];
      const entity = typeof value === "object" && value ? directory.get(value.entity) : undefined;
      const valid = typeof value === "string" ? spec.type === "number" ||
        (spec.type === "term" && !spec.initial && !value) ||
        (spec.type === "choice" ? spec.options : vocab[spec.words]).includes(value) :
        spec.type === "term" && entity && entityTypes(spec.words).includes(entity.kind) && (!value.short || isShortName(entity.name, value.short));
      if (!Object.hasOwn(args, key) || !valid) throw Error("总句「" + name + "」的「" + spec.label + "」选项或实体绑定无效。");
    }
  }
  for (const row of item.scopeRules ?? []) validate(row, false);
}

export function scopeProblems(rules?: ScopeRule[]) {
  const issues: string[] = [];
  function visit({ op, args, inputs }: ScopeRule, nested: boolean) {
    const { fields, name } = (nested ? operations : scopePatterns)[op];
    for (const child of Object.values(inputs ?? {})) visit(child, true);
    for (const [k, spec] of Object.entries(fields)) {
      if (!activeParameter({ args }, spec) || inputs?.[k] || (spec.type !== "number" && args[k] !== "")) continue;
      const issue = argumentProblem(spec, String(args[k] ?? spec.initial), new Map());
      if (issue) issues.push("总句「" + name + "」的「" + spec.label + "」" + issue + "。");
    }
    if (op === "purpose" && args.also !== "未指定" && (args.also === args.role || !["防护", "治疗", "进攻"].includes(String(args.role)))) {
      issues.push("总句中合并职业需选择两个不同的职业类别。");
    }
    if (op === "party" && +args.n > +args.total) issues.push("总句中职能人数不能超过全员人数。");
    if (op === "interval" && +args.start > +args.end) issues.push("总句中结束轮不能早于起始轮。");
  }
  for (const row of rules ?? []) visit(row, false);
  return issues;
}
