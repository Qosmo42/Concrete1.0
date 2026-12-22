// 每一种操作均指向这里的基础动作或它们的组合。编号沿用 v0.2 的小节。
export const sections = {
  文本: "2.1", 表述: "2.2", 行动: "2.4", 许可: "2.4",
  集合: "3.1", 筛选: "3.1", 排序: "3.1", 选取: "3.1", 数量: "3.1", 分组: "3.2", 配对: "3.2", 约束: "3.2",
  生成: "3.3", 移除: "3.3", 转化: "3.3", 连接: "3.3", 归属: "3.3",
  记录: "4.1", 取值: "4.1", 属性: "4.1", 命名: "4.1", 指代: "4.2", 读取: "4.2", 发生范围: "4.2", 引用: "4.3", 复用: "4.3", 覆盖: "4.3",
  计算: "4.4", 比例: "4.4", 差值: "4.4", 乘积: "4.4",
  位置: "5.1", 方向: "5.1", 朝向: "5.1", 范围: "5.1", 距离: "5.1", 角度: "5.1", 坐标: "5.1",
  空间关系: "5.2", 接触: "5.2", 移动: "5.3", 位移: "5.3", 传送: "5.3", 信号: "5.4", 观察: "5.4",
  时点: "6.1", 事件: "6.1", 期间: "6.1", 先后: "6.1", 延迟: "6.1", 间隔: "6.2",
  重复: "6.2", 序号: "6.2", 逐项: "6.2", 触发: "6.2", 条件: "6.2", 分支: "6.2",
  命中: "7.1", 参与: "7.1", 施放: "7.2", 伤害: "7.2", 分配: "7.2", 死亡: "7.2", 改变: "7.2", 设定: "7.2",
  状态: "7.3", 附加: "7.3", 解除: "7.3", 持有: "7.3", 持续: "7.3", 修正: "7.3",
  比较: "7.4", 计数: "7.4", 累计: "7.4", 结算: "8.1", 顺序: "8.1", 并列: "8.2", 假设: "8.2",
};

export type Basic = keyof typeof sections;
export type Literal = { role: string; value: string };
export type Operand = string | Literal | Step;
export type Step = { basic: Basic; args: Operand[] };
export type Programs = Record<string, Step>;

export const step = (basic: Basic, ...args: Operand[]): Step => ({ basic, args });
export const fixed = (role: string, value: string): Literal => ({ role, value });
export const group = (...args: Operand[]) => step("集合", ...args);
export const amount = (n = "n", unit: Operand = "unit") => step("数量", n, unit);
export const position = (...args: Operand[]) => step("位置", ...args);
export const subjectOf = (which = "scope", object = "object") => step("指代", which, object);
export const offset = (...args: Operand[]) => step("延迟", ...args, "precision", "seconds", "side");
export const period = (...args: Operand[]) => step("发生范围", ...args);
export const pointOf = (...args: Operand[]) => step("时点", ...args);
export const during = (...args: Operand[]) => step("期间", ...args);
export const atRange = (...args: Operand[]) => step("范围", ...args);
export const sequence = (...args: Operand[]) => step("顺序", ...args);
export const each = (...args: Operand[]) => step("逐项", ...args);
export const read = (...args: Operand[]) => step("取值", ...args);
export const compare = (...args: Operand[]) => step("比较", ...args);
export const event = (...args: Operand[]) => step("事件", ...args);
export const filter = (...args: Operand[]) => step("筛选", ...args);
export const select = (...args: Operand[]) => step("选取", ...args);
export const hit = (...args: Operand[]) => step("伤害", ...args);
export const cast = (...args: Operand[]) => step("施放", ...args);
export const move = (...args: Operand[]) => step("位移", ...args);
export const record = (...args: Operand[]) => step("记录", ...args);
export const generated = (...args: Operand[]) => step("生成", ...args, amount(), "object");
export const distribution = (...args: Operand[]) => step("分配", ...args);
export const damageType = step("属性", "element", "school");
export const direction = (...args: Operand[]) => step("方向", ...args);
export const ranked = select(step("排序", step("距离", "point"), "order"), "count");
export const relative = position("point", "direction", "distance");
export const selectedMembers = select("list", "sample", "count");

export function fieldKeys(expression: Step): string[] {
  const result = new Set<string>();
  function visit(arg: Operand) {
    if (typeof arg === "string") result.add(arg);
    else if ("basic" in arg) arg.args.forEach(visit);
  }
  visit(expression);
  return [...result];
}

export function composition(step: Step) {
  return step.args.some(item => typeof item !== "string" && "basic" in item);
}
