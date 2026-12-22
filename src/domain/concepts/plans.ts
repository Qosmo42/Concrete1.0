import { actions } from "./actions";
import { other } from "./other";
import { selection } from "./selection";
import {
  atRange, compare, each, event, fieldKeys, filter, group, period, pointOf, read, record, select, sequence, step,
  type Operand, type Programs, type Step,
} from "./steps";

export const operationPlans: Programs = { ...selection, ...actions, ...other };

const prefix = (item: Step) => step("假设", "prefix", item);
export const scopePlans: Programs = {
  capacity: prefix(each("object", compare(step("计数", "action"), "compare", "n"))),
  party: step("假设", step("数量", "total"), select("n", "role")),
  perObject: prefix(each("unit", "object", group(read("left"), read("right")))),
  ties: step("并列", step("排序", "basis"), "rule"),
  route: prefix(group(step("排序", "collection"), step("排序", "subject"), event("object", "result"))),
  firstRounds: prefix(period("rounds", read("subject", "left"), step("条件", "action", "result"))),
  transition: prefix(group(step("状态", "state"), step("触发", "event", event("verb", "object")))),
  revision: step("假设", step("属性", "subject", "part", "version"), step("约束", "conflict", "event")),
  eligible: filter("relation", "condition"),
  quota: prefix(group(step("条件", "effect"), step("分支", compare("branch", "compare", "threshold"), read("list")))),
  occurrence: prefix(period(step("序号", "number", "unit"), "trigger", read("action", "property"))),
  interval: prefix(period("start", "end", read("subject", "property"))),
  members: filter("pool", step("持有", "status", "kind")),
};

const named = (item: Step) => step("命名", item, "alias");
const verdict = (test: Step) => step("分支", test, "yes", "no");
const occurrence = step("引用", "ref", "scope");
export const clausePlans: Programs = {
  effect: named(step("触发", "condition", "action")),
  select: named(step("约束", select(filter("pool", "exclude"), "method", "target"), "limits")),
  record: named(record("owner", "value")),
  repeat: named(step("重复", step("间隔", "interval"), "counts", "action")),
  count: verdict(compare(step("计数", occurrence), "compare", "threshold")),
  branch: verdict(step("条件", "condition")),
  object: named(step("生成", "place", "object", "life")),
  area: step("结算", atRange("origin", "direction", "shape", "radius", "inner", "outer", "angle", "width", "length"), "action"),
  contact: step("触发", step("空间关系", "actor", "event", "region"), "action"),
  input: step("触发", step("行动", "actor", "event"), "cause", "action"),
  status: step("状态", "actor", "op", "amount", "status", step("持续", "duration"), "behavior"),
  vision: step("观察", "actor", "signal", "visibility", "limit"),
  read: sequence(step("读取", occurrence, "value"), "action"),
  reuse: step("复用", "ref", "overrides"),
  see: occurrence,
  text: step("文本", "display", "text"),
};

export const timingPlan = pointOf("mode", "ref", "qualifier", "seconds", "at");

// 所有显示和导出沿同一组槽位取值。多处使用的参数（例如归属者或对象）只读取一次。
const keyCache = new WeakMap<Step, readonly string[]>();
export function planFields(plan: Step) {
  if (!keyCache.has(plan)) keyCache.set(plan, fieldKeys(plan));
  return keyCache.get(plan)!;
}

export function describePlan(plan: Step, label: (key: string) => string): string {
  function describe(item: Operand): string {
    if (typeof item === "string") return label(item);
    if ("value" in item) return item.role + "＝" + item.value;
    return item.basic + (item.args.length ? "（" + item.args.map(describe).join("、") + "）" : "");
  }
  return describe(plan);
}

export function compareFields(plans: Programs, source: Record<string, { fields: Record<string, unknown> }>) {
  const errors: string[] = [];
  for (const key of new Set([...Object.keys(plans), ...Object.keys(source)])) {
    if (!Object.hasOwn(plans, key) || !Object.hasOwn(source, key)) {
      errors.push(key + " 未定义");
      continue;
    }
    const fields = new Set(Object.keys(source[key].fields));
    for (const f of planFields(plans[key])) {
      if (!fields.delete(f)) errors.push(key + "." + f + " 不存在");
    }
    for (const f of fields) errors.push(key + "." + f + " 没有用到");
  }
  return errors;
}
