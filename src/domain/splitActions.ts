import { type Atom, type Clause, type Expression, type Index, type Project, type actionLinks } from "./model";
import { concepts } from "./concepts/words";
import { entityTypes } from "./entityTypes";
import { inputsFor, operations } from "./operations";
import { makeAtom, renderExpression, setInput, wordAtom } from "./parameters";

type Link = typeof actionLinks[number];
type SourceField = string | [string, string];
type Pair = [Atom, Link, Atom];

// 只拆可单独排列的动作。比较、分支和几何计算保留同一判定上下文。
function parts(source: Atom, entities: Project["entities"]): Pair | undefined {
  let compatible = true;
  function reuse(op: string, fields: SourceField[], args: Atom["args"] = {}) {
    const result = makeAtom(op, args);
    for (const entry of fields) {
      const [from, to] = typeof entry === "string" ? [entry, entry] : entry;
      const spec = operations[op].fields[to];
      const child = source.inputs?.[from];
      if (child) {
        if (inputsFor(spec).includes(child.op)) setInput(result, to, structuredClone(child));
        else compatible = false;
        continue;
      }
      if (!Object.hasOwn(source.args, from)) continue;
      result.args[to] = structuredClone(source.args[from]);
      for (const m of source.mentions ?? []) {
        if (m.field !== from) continue;
        const bound = entities?.find(e => e.id === m.entity);
        if (bound && (spec.type !== "term" || !entityTypes(spec.words).includes(bound.kind))) compatible = false;
        (result.mentions ??= []).push({ ...m, field: to });
      }
    }
    return result;
  }
  function build(): Pair | undefined {
    switch (source.op) {
      case "castDamage":
        return [reuse("cast", ["source", "target", "skill", "times"]), "接续",
          reuse("direct", ["scale", "element", "school"], { target: "" })];
      case "catchRandom":
      case "catchSome": {
        const select = source.op === "catchSome" ? reuse("sampleList", ["list", "sample", "count"]) :
          reuse("sampleList", [["mode", "sample"], "count"], { list: "" });
        return [select, "连用", reuse("warp", [["location", "destination"], ["control", "movement"]], { actor: "" })];
      }
      case "changeTier": {
        const effect = String(source.args.effect);
        if (effect === "未指定") return;
        const [action, target] = concepts.get(effect)?.parts ?? [];
        const method = operations.remove.fields.method;
        if (!action || !target || method.type !== "choice" || !method.options.includes(action.node.value)) return;
        const object = wordAtom(target.node.value, inputsFor(operations.remove.fields.object));
        if (!object) return;
        const next = makeAtom("remove", { method: action.node.value });
        setInput(next, "object", object);
        const change = structuredClone(source);
        change.args.effect = "未指定";
        return [change, "并", next];
      }
      case "dualStatus":
        return [reuse("changeStatus", ["method", ["first", "status"]]), "并列",
          reuse("changeStatus", ["method", ["second", "status"]])];
      case "resetField":
        return [reuse("appearance", [["scene", "look"]], { method: "恢复" }), "列举",
          reuse("transform", ["actor", ["feature", "property"], "extra"], { method: "恢复" })];
      case "warpFrom": {
        const region = reuse("remove", [["area", "object"], ["consume", "method"]]);
        const move = reuse("warp", ["actor"], { movement: "传送到" });
        setInput(move, "destination", reuse("relativePoint", ["point", "direction", "distance"], { format: "量取" }));
        return [region, "接续", move];
      }
      case "lineToward":
      case "coneAt": {
        const share = String(source.args.share);
        if (!["由线内玩家分摊", "由线内玩家均分", "由扇形内玩家分摊", "由扇形内玩家均分"].includes(share)) return;
        const cast = structuredClone(source);
        cast.args.share = "未指定";
        const distribution = makeAtom("distributeHit", { effect: share.endsWith("分摊") ? "分摊" : "均分", format: "分配" });
        setInput(distribution, "members", makeAtom("inArea", {
          area: source.op === "lineToward" ? "线" : "扇形", side: "内", pool: "玩家", format: "直接连用",
        }));
        return [cast, "接续", distribution];
      }
    }
  }
  const pair = build();
  return compatible ? pair : undefined;
}

export function splitAction(expression: Expression, at: number, c: Clause, index: Index, entities?: Project["entities"]) {
  const source = expression.items[at];
  if (!source) return;
  const pair = parts(source, entities);
  if (!pair) return;
  const [first, join, second] = pair;
  const links = expression.items.slice(1).map((_, i) => expression.links?.[i] ?? expression.join as Link);
  links.splice(at, 0, join);
  const items = structuredClone(expression.items);
  items.splice(at, 1, first, second);
  const next: Expression = { items, join: links[0] };
  if (links.some(link => link !== links[0])) next.links = links;
  if (renderExpression(expression, c, index) !== renderExpression(next, c, index)) return;
  return next;
}
