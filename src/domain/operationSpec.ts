import type { Clause } from "./model";
import type { Vocabulary } from "./vocabulary";

type Result = Clause["output"];
export type NumberKind = "integer" | "positive" | "natural" | "percent" | "angle";
type Implicit = "前项对象" | "不限名单" | "不指定对象";
export type Parameter = { label: string; initial: string; optional?: boolean; when?: { field: string; value: string } } & (
  | { type: "choice"; options: string[]; labels?: Readonly<Record<string, string>> }
  | { type: "term"; words: Vocabulary; accepts: Result[]; binding?: "any" | "source"; baseOnly?: boolean; implicit?: Implicit }
  | { type: "number"; unit: string; rule: NumberKind }
);
export type Operation = {
  name: string;
  fields: Record<string, Parameter>;
  write: (args: Record<string, string>, anchor?: Clause, sources?: Partial<Record<string, Result | "组合">>) => string;
};
export const pick = (label: string, options: string[]): Extract<Parameter, { type: "choice" }> => ({ label, type: "choice", options, initial: options[0] });
export const term = (label: string, words: Vocabulary, initial: string, ...accepts: Result[]): Extract<Parameter, { type: "term" }> =>
  ({ label, type: "term", words, initial, accepts });
export const baseTerm = (label: string, words: Vocabulary, initial: string, ...accepts: Result[]): Parameter =>
  ({ label, type: "term", words, initial, accepts, baseOnly: true });
export const boundTerm = (label: string, binding: "any" | "source", ...accepts: Result[]): Parameter =>
  ({ label, type: "term", words: "aliases", initial: "", accepts, binding });
export const num = (label: string, unit: string, initial = "1", rule: NumberKind = "integer"): Parameter =>
  ({ label, type: "number", initial, unit, rule });
export const op = (name: string, fields: Operation["fields"], write: Operation["write"]): Operation => ({ name, fields, write });

// 句内数量保留中文计数，输入超出常用两位数时直接显示原数。
export function chinese(n: string, ordinal = false) {
  if (!/^[1-9]\d?$/.test(n)) return n;
  if (n === "2" && !ordinal) return "两";
  const digits = "零一二三四五六七八九";
  const tens = Math.floor(+n / 10);
  const units = +n % 10;
  return (tens ? (tens > 1 ? digits[tens] : "") + "十" : "") + (units ? digits[units] : "");
}

export const choice = (label: string, ...options: string[]) => pick(label, options);
export function implicit(field: Parameter, implicit: Implicit): Parameter {
  if (field.type !== "term") throw Error("只有词条可省略指代 " + field.label);
  return { ...field, implicit };
}
export const defaulted = (spec: Parameter): Parameter => ({ ...spec, optional: true });
export const optionalChoice = (label: string, ...options: string[]): Parameter => ({ ...pick(label, options), optional: true });
export const optional = (value: string) => value === "未指定" ? "" : value;
