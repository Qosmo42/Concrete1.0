import { comparisons } from "./calculations";
import { choice, defaulted, num, type Parameter } from "./operationSpec";

export const countLimits = [
  ["有人", "超过", "0"], ["无人", "恰好", "0"], ["单人", "恰好", "1"], ["多人", "超过", "1"],
  ["超员", "超过", "定额"], ["足额", "恰好", "定额"], ["缺员", "不足", "定额"],
] as const;

export function countFields(field: "who" | "branch") {
  const when = { field, value: "人数" };
  return {
    compare: { ...defaulted(choice("人数关系", ...comparisons)), when },
    threshold: { ...defaulted(num("人数门槛", "人", "1", "natural")), when },
  };
}

export const participation = {
  side: defaulted(choice("位置", "内", "外")),
  who: choice("判定", "有人参与", "无人参与", "人数"),
  ...countFields("who"),
};

export function explicitCount(fields: Record<string, Parameter>, key: string, word: string) {
  if (fields.threshold?.when?.field !== key || fields.threshold.when.value !== "人数") return;
  const entry = countLimits.find(([label]) => word === label + (key === "who" ? "参与" : ""));
  if (!entry || entry[2] === "定额") return;
  return { [key]: "人数", compare: entry[1], threshold: entry[2] };
}

export function countText(a: Record<string, string>, field: "who" | "branch") {
  if (a[field] !== "人数") return a[field];
  const suffix = field === "who" ? "参与" : "";
  const entry = countLimits.find(([label, compare, number]) =>
    compare === a.compare && number === a.threshold && (suffix ? ["有人", "无人"] : ["无人", "单人", "多人"]).includes(label));
  return (entry?.[0] ?? a.compare + " " + a.threshold + " 人") + suffix;
}
