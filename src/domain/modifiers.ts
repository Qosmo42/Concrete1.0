import { chinese, defaulted, num, type Parameter } from "./operationSpec";

export const scaleWords: Readonly<Record<string, string>> = { 翻倍: "2", 减半: "0.5" };

export function coefficient(field: string): Parameter {
  return { ...defaulted(num("倍率", "倍", "1.5", "positive")), when: { field, value: "乘" } };
}

export function modifier(change: string, factor: string) {
  if (change !== "乘") return change;
  return Object.entries(scaleWords).find(([, n]) => n === factor)?.[0] ?? "乘以 " + factor;
}

export const periodic: Readonly<Record<string, { action: string; unit: string; effect: string }>> = {
  受到一次伤害: { action: "受到", unit: "次", effect: "伤害" },
  恢复一次体力: { action: "恢复", unit: "次", effect: "体力" },
  失去一层状态: { action: "失去", unit: "层", effect: "状态" },
  获得一层状态: { action: "获得", unit: "层", effect: "状态" },
};

export const periodicChoices = Object.fromEntries(Object.entries(periodic).map(([k, v]) => [k, v.action + v.effect]));

export function periodicText(change: string, count: string) {
  const item = periodic[change];
  return item.action + chinese(count) + item.unit + item.effect;
}
