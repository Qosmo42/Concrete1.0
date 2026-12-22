import type { Entity, ScopeRule } from "./model";
import { entityTypes } from "./entityTypes";
import { inputsFor, operations, type Parameter } from "./operations";
import { primaryTerm } from "./parameters";
import { vocab } from "./vocabulary";
import { combinationFor } from "./wordCombinations";

// 总句在条款之外，没有可引用的前一条结果。对象、位置和角色仍使用本工程实体。
export function scopeInputs(field: Parameter) {
  return inputsFor(field).filter(op =>
    Object.values(operations[op].fields).every(f => f.type !== "term" || !f.binding));
}

export function* scopeArguments(rows: ScopeRule[] = []): Generator<ScopeRule["args"][string]> {
  for (const row of rows) {
    yield* Object.values(row.args);
    if (row.inputs) yield* scopeArguments(Object.values(row.inputs));
  }
}

export function setScopeValue(row: ScopeRule, key: string, value: ScopeRule["args"][string]) {
  delete row.inputs?.[key];
  if (row.inputs && !Object.keys(row.inputs).length) delete row.inputs;
  row.args[key] = value;
}

function compatible(value: ScopeRule["args"][string] | undefined, field: Parameter, entities: Entity[]) {
  if (!value || field?.type !== "term") return false;
  return typeof value === "string" ? vocab[field.words].includes(value) :
    entities.some(e => e.id === value.entity && entityTypes(field.words).includes(e.kind));
}

export function combineScope(row: ScopeRule, key: string, spec: Parameter, op: string, entities: Entity[],
  preset?: Record<string, string>) {
  const prior = row.inputs?.[key];
  const old = prior ? prior.args[primaryTerm[prior.op]] : row.args[key];
  if (!op) {
    setScopeValue(row, key, compatible(old, spec, entities) ? old : spec.initial);
    return;
  }
  if (!scopeInputs(spec).includes(op)) throw Error("总句的「" + spec.label + "」不能用这项组合。");
  const child: ScopeRule = { op, args: {} };
  const main = primaryTerm[op];
  for (const [k, f] of Object.entries(operations[op].fields)) {
    let value: ScopeRule["args"][string] = preset?.[k] ?? f.initial;
    if (!preset && k === main && compatible(old, f, entities)) value = old;
    if (!preset && op === "selectedObject" && k === "which") value = "未指定";
    if (f.type === "term" && typeof value === "string") {
      const item = combinationFor(value, scopeInputs(f));
      if (item) {
        combineScope(child, k, f, item.op, entities, item.args);
        continue;
      }
    }
    child.args[k] = value;
  }
  (row.inputs ??= {})[key] = child;
  delete row.args[key];
}
