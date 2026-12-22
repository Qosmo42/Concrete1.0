import { operationPlans, planFields } from "./concepts/plans";
import { positive } from "./calculations";
import { entityTypes } from "./entityTypes";
import { actionLinks, allAtoms, atomPaths, type Argument, type Atom, type Clause, type Entity, type Expression, type Index } from "./model";
import { fieldType, inputsFor, operations, optionsFor, type Parameter } from "./operations";
import { templates, timed } from "./templates";
import { combinationFor } from "./wordCombinations";

export function makeAtom(op: string, args: Atom["args"] = {}): Atom {
  if (!Object.hasOwn(operations, op)) throw Error("未知参数类型 " + op);
  const defaults = Object.entries(operations[op].fields).filter(([, spec]) => !spec.optional).map(([k, spec]) => [k, spec.initial]);
  return { op, args: { ...Object.fromEntries(defaults), ...args } };
}

// 旧工程没有新增的写法选项。读取默认值时不改原参数，也不影响与原稿的比对。
export function argumentFor(atom: Atom, key: string, spec: Parameter): Argument {
  return atom.args[key] ?? (spec.optional ? spec.initial : "");
}

export function activeParameter(atom: { args: Record<string, unknown> }, spec: Parameter) {
  return !spec.when || atom.args[spec.when.field] === spec.when.value;
}

export function wordAtom(word: string, allowed: string[]) {
  const choice = combinationFor(word, allowed);
  if (!choice) return;
  const atom = makeAtom(choice.op, choice.args);
  expandDefaults(atom);
  return atom;
}

function expandDefaults(atom: Atom) {
  for (const [key, spec] of Object.entries(operations[atom.op].fields)) {
    const value = atom.args[key];
    if (spec.type !== "term" || typeof value !== "string" || atom.mentions?.some(m => m.field === key)) continue;
    const child = wordAtom(value, inputsFor(spec));
    if (child) setInput(atom, key, child);
  }
}

export function switchAtom(previous: Atom, op: string, index: Index) {
  const next = makeAtom(op);
  const prior = operations[previous.op].fields;
  for (const [key, spec] of Object.entries(operations[op].fields)) {
    const before = prior[key];
    const value = previous.args[key];
    if (before?.optional && value === undefined && !previous.inputs?.[key]) continue;
    if (!before || before.type !== spec.type) continue;
    const input = previous.inputs?.[key];
    if (input) {
      if (before.type === "term" && spec.type === "term" && before.words === spec.words && inputsFor(spec).includes(input.op)) {
        (next.inputs ??= {})[key] = structuredClone(input);
        delete next.args[key];
      }
      continue;
    }
    if (before.label !== spec.label) continue;
    if (spec.type === "choice" && (typeof value !== "string" || !spec.options.includes(value))) continue;
    if (spec.type === "term" && before.type === "term" && spec.words !== before.words) continue;
    if (spec.type === "number" && before.type === "number" && spec.unit !== before.unit) continue;
    if (argumentProblem(spec, value, index)) continue;
    next.args[key] = value;
    for (const m of previous.mentions ?? []) {
      if (m.field === key) (next.mentions ??= []).push({ ...m });
    }
  }
  return next;
}

export function setInput(atom: Atom, field: string, input?: Atom) {
  const spec = operations[atom.op].fields[field];
  if (!Object.hasOwn(operations[atom.op].fields, field) || (input && !inputsFor(spec).includes(input.op))) throw Error("该参数不能使用所选组合。");
  if (atom.mentions) {
    atom.mentions = atom.mentions.filter(m => m.field !== field);
    if (!atom.mentions.length) delete atom.mentions;
  }
  if (input) {
    (atom.inputs ??= {})[field] = input;
    delete atom.args[field];
  } else {
    delete atom.inputs?.[field];
    if (atom.inputs && !Object.keys(atom.inputs).length) delete atom.inputs;
    atom.args[field] = spec.initial;
  }
}

// 只传递同一语义位置的值。组合中的附加条件（如塔的位置）不能顶替主体。
export const primaryTerm: Readonly<Record<string, string>> = {
  counted: "object", selectedObject: "object", subject: "actor", zonePlayers: "group", inArea: "pool",
  byStatus: "pool", membership: "pool", namedList: "list", relativePoint: "point",
  objectLocation: "object", actorLocation: "actor", relativeOwner: "object", toward: "point",
};

function carryTerm(from: Atom, key: string, to: Atom, dest: string, index: Index, entities: Entity[]) {
  const old = operations[from.op].fields[key], next = operations[to.op].fields[dest];
  const value = from.args[key];
  if (old?.type !== "term" || next?.type !== "term" || !value || value === "未指定" || argumentProblem(next, value, index)) return;
  const marks = from.mentions?.filter(m => m.field === key) ?? [];
  const compatibleObjects = (old.words === "collections" && next.words === "objects") ||
    (old.words === "objects" && next.words === "collections");
  if (typeof value === "string" && old.words !== next.words && !compatibleObjects) {
    const allowed = entityTypes(next.words);
    if (!marks.some(m => m.start === 0 && entities.some(e => e.id === m.entity && e.name === value && allowed.includes(e.kind)))) return;
  }
  to.args[dest] = value;
  for (const mark of marks) (to.mentions ??= []).push({ ...mark, field: dest });
}

export function composeInput(atom: Atom, field: string, op: string, index: Index, entities: Entity[] = []) {
  const child = atom.inputs?.[field];
  if (!op) {
    if (!child) return;
    setInput(atom, field);
    carryTerm(child, primaryTerm[child.op], atom, field, index, entities);
    return;
  }
  const prior = atom.args[field];
  if (!child && typeof prior === "string" && !atom.mentions?.some(m => m.field === field)) {
    const preset = wordAtom(prior, [op]);
    if (preset) return setInput(atom, field, preset);
  }
  const input = child ? switchAtom(child, op, index) : makeAtom(op);
  if (!child) {
    if (["selectedObject", "subject"].includes(op)) input.args.which = "未指定";
    carryTerm(atom, field, input, primaryTerm[op], index, entities);
  }
  if (atom.op === "pairAngle" && op === "counted" && child?.op !== "counted") {
    input.args.n = "2";
    input.args.unit = "未指定";
  }
  expandDefaults(input);
  setInput(atom, field, input);
}

function assertAtom(atom: Atom, where: string) {
  const { args, inputs = {} } = atom;
  const { fields } = operations[atom.op];
  if ([...Object.keys(args), ...Object.keys(inputs)].some(k => !Object.hasOwn(fields, k))) {
    throw Error(where + "的参数数量不匹配。");
  }
  for (const [key, spec] of Object.entries(fields)) {
    const label = where + "的「" + spec.label + "」";
    if (Object.hasOwn(inputs, key)) {
      if (Object.hasOwn(args, key) || !inputsFor(spec).includes(inputs[key].op)) throw Error(label + "不支持此组合。");
      assertAtom(inputs[key], label);
      continue;
    }
    if (spec.optional && !Object.hasOwn(args, key)) continue;
    const arg = args[key];
    if (!Object.hasOwn(args, key) ||
        (typeof arg !== "string" && (spec.type !== "term" || !spec.accepts.length)) ||
        (spec.type === "choice" && !spec.options.includes(String(arg)))) {
      throw Error(label + "缺失或不支持。");
    }
  }
}

export function atomFor(c: Clause, op: string, index: Index, previous?: Atom) {
  const atom = previous ? switchAtom(previous, op, index) : makeAtom(op);
  expandDefaults(atom);
  if (op === "readNamed" && index.get(c.values.ref)?.c.values.alias?.trim()) {
    atom.args.result = { ref: c.values.ref };
  }
  return atom;
}

export function setExpression(c: Clause, field: string, expression?: Expression) {
  if (expression) {
    (c.parameters ??= {})[field] = expression;
  } else if (c.parameters) {
    delete c.parameters[field];
    if (Object.keys(c.parameters).length === 0) delete c.parameters;
  }
}

export function joinsFor(field: string): Exclude<Expression["join"], undefined>[] {
  switch (fieldType(field)) {
    case "条件": return ["全部满足", "至少满足一项", "恰好满足一项"];
    case "动作": return [...actionLinks];
    default: return [];
  }
}

type Link = typeof actionLinks[number];

export function setLink(expr: Expression, before: number, link: Link) {
  const links = expr.items.slice(1).map((_, i) => expr.links?.[i] ?? expr.join as Link);
  links[before - 1] = link;
  expr.join = links[0];
  if (links.every(item => item === links[0])) delete expr.links;
  else expr.links = links;
}

export function removePart(expr: Expression, at: number) {
  expr.items.splice(at, 1);
  if (expr.links) {
    expr.links.splice(Math.max(0, at - 1), 1);
    expr.join = expr.links[0];
    if (expr.links.every(item => item === expr.join)) delete expr.links;
  }
  if (expr.items.length === 1) delete expr.join;
}

export function fieldName(c: Clause, field: string) {
  if (timed(c.kind) && field === "at") return "触发时点";
  if (timed(c.kind) && field === "qualifier") return "事件限定";
  return templates[c.kind].fields.find(f => f.key === field)?.label;
}

// 文件边界只接受已知结构。缺值、失效引用等可修复问题由审校显示，作者仍能保存草稿。
export function assertExpressions(c: Clause) {
  for (const [field, expression] of Object.entries(c.parameters ?? {})) {
    const { items, join } = expression;
    const where = "「" + c.name + " / " + (fieldName(c, field) ?? field) + "」";
    if (!fieldName(c, field) || (items.length > 1 ? !join || !joinsFor(field).includes(join) : join !== undefined)) {
      throw Error(where + "不支持此参数组合。");
    }
    if (expression.links && (fieldType(field) !== "动作" || items.length < 3 || expression.links.length !== items.length - 1 || expression.links[0] !== join)) {
      throw Error(where + "的逐项连接与动作数量或组合方式不匹配。");
    }
    for (const item of items) {
      if (!optionsFor(c, field).includes(item.op)) throw Error(where + "不支持此参数类型。");
      assertAtom(item, where);
    }
  }
}

export function activeExpressions(c: Clause) {
  return Object.entries(c.parameters ?? {}).filter(([field]) => {
    if (field === "at") return c.time.mode === "指定时点";
    if (field === "qualifier") return c.time.mode !== "指定时点";
    const spec = templates[c.kind].fields.find(f => f.key === field);
    return !spec?.visible || spec.visible(c.values);
  });
}

export function expressionRefs(c: Clause): string[] {
  const ids: string[] = [];
  for (const [, expr] of activeExpressions(c)) {
    for (const { args } of allAtoms(expr.items)) {
      for (const value of Object.values(args)) if (typeof value !== "string") ids.push(value.ref);
    }
  }
  return ids;
}

export function aliasText(c: Clause, id: string, index: Index) {
  const from = index.get(id);
  if (!from?.c.values.alias?.trim()) return "〔结果失效〕";
  const path = from.m === index.get(c.id)?.m ? "" : from.path + from.number + "的";
  return path + "「" + from.c.values.alias + "」";
}

export const linkText: Record<typeof actionLinks[number], string> = {
  同时: "，同时", 结算后: "。该动作结算后，", 分句: "。", 接续: "，", 并且: "，并", 随后: "，随后",
  连用: "", 并列: "与", 列举: "、", 并: "并",
};
export function renderExpression(expr: Expression, c: Clause, index: Index) {
  function renderAtom(atom: Atom): string {
    const { op, inputs, mentions } = atom;
    const spec = operations[op];
    const text: Record<string, string> = {};
    const sources: Partial<Record<string, Clause["output"] | "组合">> = {};
    for (const key of planFields(operationPlans[op])) {
      const desc = spec.fields[key];
      if (!activeParameter(atom, desc)) continue;
      if (inputs?.[key]) {
        text[key] = renderAtom(inputs[key]);
        sources[key] = inputs[key].op === "namedList" ? "名单" : "组合";
        continue;
      }
      const value = argumentFor(atom, key, desc);
      if (typeof value !== "string") sources[key] = index.get(value.ref)?.c.output;
      const short = mentions?.find(m => m.field === key)?.short;
      if (value === "" && desc.type === "term" && desc.implicit) {
        text[key] = "";
      } else {
        text[key] = typeof value === "string" ? short || value || (desc.optional && !desc.initial ? "" : "〔" + desc.label + "〕") : aliasText(c, value.ref, index);
      }
    }
    return spec.write(text, index.get(c.time.ref)?.c, sources);
  }
  const parts = expr.items.map(renderAtom);
  switch (expr.join) {
    case "同时": case "结算后": case "分句": case "接续": case "并且": case "随后":
    case "连用": case "并列": case "列举": {
      const join = expr.join;
      return parts.map((part, i) => {
        if (!i) return part;
        const link = expr.links?.[i - 1] ?? join;
        const previous = expr.items[i - 1], current = expr.items[i];
        const method = current.args.method;
        // 并列同一动作时共用谓语。任一动作改动、换位或脱离上项后恢复完整写法。
        const shared = (link === "并列" && previous.op === "changeStatus" && current.op === "changeStatus") ||
          (link === "列举" && previous.op === "appearance" && current.op === "transform" && method === "恢复");
        const omit = shared && typeof method === "string" && method === previous.args.method;
        return linkText[link] + (omit ? part.slice(method.length) : part);
      }).join("");
    }
    case "全部满足": return parts.join("，且");
    case "至少满足一项": case "恰好满足一项": return expr.join + "（" + parts.join("、") + "）";
    default: return parts[0];
  }
}

export function selectedTime(c: Clause, index: Index) {
  const key = c.time.mode === "指定时点" ? "at" : "qualifier";
  const expression = c.parameters?.[key];
  return expression ? renderExpression(expression, c, index) : c.time[key];
}

export function argumentProblem(spec: Parameter, value: Argument, index: Index): string | undefined {
  if (typeof value !== "string") {
    const target = index.get(value.ref)?.c;
    if (!target?.values.alias?.trim()) return "引用的结果已失效，请重新选择";
    if (spec.type === "term" && !spec.accepts.includes(target.output)) return "需要引用" + spec.accepts.join("或");
    return;
  }
  if (value === "" && ((spec.optional && !spec.initial) || (spec.type === "term" && spec.implicit))) return;
  if (!/[^\p{White_Space}\p{Default_Ignorable_Code_Point}]/u.test(value)) return "尚未填写";
  if (spec.type === "number") {
    if (spec.rule === "integer" && (!/^[1-9]\d*$/.test(value) || !Number.isSafeInteger(+value))) return "须为正整数";
    if (spec.rule === "natural" && (!/^(0|[1-9]\d*)$/.test(value) || !Number.isSafeInteger(+value))) return "须为非负整数";
    if (spec.rule === "positive" && !positive(value)) return "须为正数";
    if (spec.rule === "angle" && (!positive(value) || +value > 360)) return "须大于 0° 且不超过 360°";
    if (spec.rule === "percent" && (!/^(?:0|[1-9]\d*)(?:\.\d+)?$/.test(value) || +value > 100)) return "须在 0% 到 100% 之间";
  }
  if (spec.type === "term" && spec.binding) return "请选择命名结果";
  if (spec.type === "term" && /[\r\n]/.test(value)) return "不能包含换行";
  if (spec.type === "term" && ["skills", "statuses"].includes(spec.words) && /[「」]/.test(value)) return "请只填名称，外层引号由句型提供";
}

export function hasPreviousTarget(expr: Expression, i: number) {
  const op = expr.items[i].op;
  const previous = expr.items[i - 1]?.op;
  return (op === "warp" && previous === "sampleList") || (op === "direct" && previous === "cast");
}

export function parameterIssues(c: Clause, index: Index) {
  const problems: { message: string; field: string }[] = [];
  for (const [field, expr] of activeExpressions(c)) {
    expr.items.forEach((root, i) => {
      const { op, args } = root;
      if (op === "linkedStatus") {
        const anchor = index.get(c.time.ref)?.c;
        if (anchor?.kind !== "status" || !anchor.values.status?.trim()) {
          problems.push({ field: "timeRef", message: "沿用状态变化时，请把时序来源设为已填写状态名的状态属性条款。" });
        }
      }
      if (op === "grouping" && [args.group, args.tie, args.shortage].every(v => v === "未指定")) {
        problems.push({ field: field + "-" + i + "-group", message: "请至少选择一条选取限制，或移除该组参数。" });
      }
      const pair = root.inputs?.pair;
      if (op === "pairAngle" && pair?.op === "counted") {
        const base = field + "-" + i + "-pair-";
        if (pair.args.n !== "2") problems.push({ field: base + "n", message: "夹角需要两个对象，请把数量设为 2 或改用一对对象的引用。" });
        if (!pair.args.object && !pair.inputs?.object) problems.push({ field: base + "object", message: "请选择计算夹角的对象。" });
        if (pair.args.suffix !== "未指定") problems.push({ field: base + "suffix", message: "夹角描述对象之间的位置，请将计数用途改为「未指定」。" });
      }
      if (op === "vertices" && +args.sides < 3) {
        problems.push({ field: field + "-" + i + "-sides", message: "多边形至少需要三个顶点。" });
      }
      if (op === "multiRecord" && args.method === "不重复" && +args.chosen > +args.pool) {
        problems.push({ field: field + "-" + i + "-chosen", message: "不重复抽取的条数不能超过候选线段总数。" });
      }
      if (op === "pairRoles" && args.mode === "一一配对" && +args.left !== +args.right) {
        problems.push({ field: field + "-" + i + "-right", message: "一一配对需要两组人数相同。" });
      }
      if (op === "distribute" && new Set([args.first, args.second, args.third]).size !== 3) {
        problems.push({ field: field + "-" + i + "-third", message: "三类属性需要互不相同。" });
      }
      if (op === "roundRange" && args.start && args.end && +args.start > +args.end) {
        problems.push({ field: field + "-" + i + "-end", message: "结束轮不能早于起始轮。" });
      }
      for (const { atom, path } of atomPaths(root)) for (const [key, spec] of Object.entries(operations[atom.op].fields)) {
        if (atom.inputs?.[key] || !activeParameter(atom, spec)) continue;
        const arg = argumentFor(atom, key, spec);
        if (atom.op === "purpose" && key === "also" && arg !== "未指定" &&
            (arg === atom.args.role || !["防护", "治疗", "进攻"].includes(String(atom.args.role)))) {
          problems.push({
            field: [field, i, ...path, key].join("-"),
            message: "合并职业时，请选择两个不同的职业类别。全体和排除类选项应单独使用。",
          });
        }
        const missing = spec.type === "term" && spec.implicit === "前项对象" && arg === "" &&
          (path.length > 0 || !hasPreviousTarget(expr, i));
        const mismatch = spec.type === "term" && spec.binding === "source" && typeof arg !== "string" && arg.ref !== c.values.ref;
        const error = missing ? "需先选取或施放，或改为指定对象" : mismatch ? "须来自所选引用条款" : argumentProblem(spec, arg, index);
        if (!error) continue;
        const position = expr.items.length > 1 ? "第 " + (i + 1) + " 项" : "";
        problems.push({
          message: `「${fieldName(c, field)}」${position}的「${spec.label}」${error}。`,
          field: [field, i, ...path, key].join("-"),
        });
      }
    });
  }
  return problems;
}
