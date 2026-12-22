import { resolveCount, roundCounts, validCounts } from "./calculations";
import type { Atom, Clause, ScopeRule } from "./model";
import { activeExpressions } from "./parameters";
import { operations } from "./operations";

type Suggestion = {
  clause: string; field: string; message: string;
  sync?: { label: string; write: (draft: Clause) => void };
  choices?: { label: string; write: (clauses: Clause[]) => void }[];
};

function positiveInt(value: unknown): value is string {
  return typeof value === "string" && /^[1-9]\d*$/.test(value) && Number.isSafeInteger(+value);
}

function picksFor(c: Clause, fused: string) {
  const items = c.parameters?.yes?.items ?? [];
  return items.flatMap((item, at) => {
    let holder = item, field = "location";
    if (item.op !== fused) {
      const next = items[at + 1];
      if (fused === "catchList" || item.op !== "sampleList" || next?.op !== "warp" || next.args.actor !== "") return [];
      if ((fused === "catchRandom") !== (item.args.list === "")) return [];
      holder = next;
      field = "destination";
    }
    const bound = holder.mentions?.find(m => m.field === field && m.start === 0);
    const destination = bound ? "id:" + bound.entity : holder.args[field];
    return [{ at, item, destination }];
  });
}

const selected = (c: Clause | undefined, field: string) => c?.parameters?.[field]?.items[0];

// 同一对象在不同位置、具有不同特征时不可混用。简称只影响显示。
function argumentKey(atom: Atom, field: string): string {
  const child = atom.inputs?.[field];
  if (child) return JSON.stringify([child.op, ...Object.keys(operations[child.op].fields).map(k => argumentKey(child, k))]);
  const value = atom.args[field];
  const ids = atom.mentions?.filter(m => m.field === field).map(m => [m.start, m.entity]);
  return JSON.stringify([value, ids ?? []]);
}

// 同一名单、范围、时点恰有三路时，分别核对门槛与取人数。其他人数条件可以并存。
function quotas(clauses: Clause[]) {
  const groups = new Map<string, number[]>();
  clauses.forEach((c, i) => {
    if (c.kind !== "count" || !c.values.ref || !c.values.scope && !c.parameters?.scope) return;
    const time = c.time.mode === "指定时点" ? "at" : "qualifier";
    const key = JSON.stringify([c.values.ref, c.parameters?.scope ?? c.values.scope,
      c.bindings.filter(b => b.field === "scope"), c.time.mode, c.time.ref, c.parameters?.[time] ?? c.time[time],
      c.time.mode === "延迟" ? c.time.seconds : null]);
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key)!.push(i);
  });
  const issues: Suggestion[] = [];
  for (const indices of groups.values()) {
    if (indices.length !== 3) continue;
    const [low, exact, high] = ["不足", "恰好", "超过"].map(op => indices.find(i => clauses[i].values.compare === op));
    if (low === undefined || exact === undefined || high === undefined) continue;
    const ordered = [low, exact, high];
    const steps = ordered.map(i => clauses[i]);
    const clause = steps[1].id;
    const values = steps.map(c => c.values.threshold);
    if (values.some(n => resolveCount("恰好", n, 0) === "未知")) continue;
    const options = [...new Set(values)];
    if (options.length > 1) {
      const message = steps.map(c => c.values.compare + " " + c.values.threshold + " 人").join("、");
      issues.push({ clause, field: "threshold", message: message + "。同一名单的三路定额不同，请核对空档或重复触发。",
        choices: options.map(n => ({ label: "三路判定统一为 " + n + " 人", write: draft => {
          for (const i of ordered) draft[i].values.threshold = n;
        } })),
      });
      continue;
    }
    const n = values[1];
    if (!positiveInt(n)) continue;
    const actions = ["catchRandom", "catchList", "catchSome"];
    const picks = steps.map((c, i) => picksFor(c, actions[i]));
    if (picks.some(items => items.length !== 1 || !items[0].destination || items[0].destination !== picks[0][0].destination)) continue;
    const objects = picks.map(items => items[0].item);
    if (objects.some(a => !positiveInt(a.args.count)) ||
        objects.slice(1).some(a => typeof a.args.list === "string" || a.args.list.ref !== steps[1].values.ref)) continue;
    if (objects.every(a => a.args.count === n)) continue;
    issues.push({ clause, field: "threshold",
      message: "三路定额为 " + n + " 人，缺额、足额、超员分支分别取 " + objects.map(a => a.args.count).join("、") + " 人。",
      choices: [{ label: "三处取人数改为 " + n + " 人", write: draft => {
        ordered.forEach((i, j) => { draft[i].parameters!.yes.items[picks[j][0].at].args.count = n; });
      } }],
    });
  }
  return issues;
}

function boundObject(item: Atom) {
  return item.mentions?.find(m => m.field === "object" && !m.start)?.entity;
}

function pairedObjects(clauses: Clause[]) {
  const pairs = new Map<string, Atom[]>();
  for (const c of clauses) {
    const actions = c.parameters?.action?.items;
    actions?.forEach((a, i) => {
      if (a.op !== "across" || actions[i + 1]?.op !== "pairBy") return;
      const id = boundObject(a);
      if (!id) return;
      if (!pairs.has(id)) pairs.set(id, []);
      pairs.get(id)!.push(a);
    });
  }
  return pairs;
}

// 数值可以有意不同，只有作者选择同步才会修改。
export function relations(clauses: Clause[], scopes: ScopeRule[] = []) {
  const byId = new Map(clauses.map(c => [c.id, c]));
  const issues = quotas(clauses);
  const quotasToCheck = new Set(issues.map(issue => issue.clause));
  const pairs = pairedObjects(clauses);
  const limits = scopes.filter(s => s.op === "firstRounds");
  for (const c of clauses) {
    const clause = c.id;
    const suggest = (part: Atom, key: string, value: unknown, subject: string, unit: string) => {
      const current = part.args[key];
      if (!positiveInt(value) || !positiveInt(current) || value === current) return;
      const field = Object.keys(c.parameters!).find(f => c.parameters![f].items.includes(part))!;
      const i = c.parameters![field].items.indexOf(part);
      issues.push({ clause, field: field + "-" + i + "-" + key,
        message: subject + "为 " + value + " " + unit + "，本项为 " + current + " " + unit + "。",
        sync: { label: "改为 " + value + " " + unit, write: d => { d.parameters![field].items[i].args[key] = value; } },
      });
    };
    const time = selected(c, "at");
    const limit = limits.length === 1 ? limits[0].args.rounds : undefined;
    if (c.time.mode === "指定时点" && time?.op === "roundRange" && positiveInt(limit) &&
        positiveInt(time.args.end) && +time.args.end > +limit) {
      if (positiveInt(time.args.start) && +time.args.start <= +limit) suggest(time, "end", limit, "总句限定的末轮", "轮");
      else issues.push({ clause, field: "at", message: "总句只列前 " + limit + " 轮，本条的轮次已超出范围。" });
    }
    if (c.kind === "read") {
      const source = byId.get(c.values.ref);
      const target = selected(source, "target");
      const record = selected(source, "value");
      const count = target?.op === "quantity" && target.args.unit === "人" ? target.args.n : target?.args.count;
      const value = selected(c, "value");
      if (value?.op === "lockedCount") suggest(value, "count", count, "锁定人数", "人");
      for (const item of c.parameters?.action?.items ?? []) {
        if (["centers", "fromObjects"].includes(item.op)) suggest(item, "count", count, "选取人数", "人");
        if (item.op === "typeBranch" && record?.op === "configuration") {
          const party = scopes.filter(s => s.op === "party" && s.args.role === item.args.role);
          const available = party.length === 1 ? party[0].args.n : undefined;
          if (positiveInt(available) && positiveInt(item.args.count) && +item.args.count > +available) {
            suggest(item, "count", available, "总句中的" + item.args.role + "人数", "人");
          }
          const first = argumentKey(record, "first"), second = argumentKey(record, "second"), kind = argumentKey(item, "kind");
          const number = first === kind ? record.args.left : second === kind ? record.args.right : undefined;
          if (first === second) issues.push({ clause, field: "action", message: "两种配置的对象和限定相同，请核对对象、位置和特征。" });
          else if (number) suggest(item, "size", number, "该配置的记录数量", "个");
          else issues.push({ clause, field: "action", message: "分支指定的对象不在来源条款记录的两种配置内。" });
        }
      }
    }
    if (c.kind === "object") {
      const object = selected(c, "object");
      const life = selected(c, "life");
      if (object && life?.op === "distribute" && positiveInt(life.args.n)) {
        suggest(object, "n", String(+life.args.n * 3), "三类属性合计", "个");
      }
      if (object && (life?.op === "twinAngle" || life?.op === "pairAngle")) {
        suggest(object, "n", "2", "夹角涉及的对象数", "个");
      }
    }
    for (const [, expr] of activeExpressions(c)) {
      expr.items.forEach((item, i) => {
        if (item.op === "changeTier" && expr.items[i - 1]?.op === "sampleList") {
          suggest(item, "count", expr.items[i - 1].args.count, "上一步选取人数", "人");
        }
        if (item.op === "processGroups" && item.args.unit === "对") {
          const origins = pairs.get(boundObject(item) ?? "");
          if (origins?.length === 1) suggest(item, "n", origins[0].args.n, "按两侧一一配对的总数", "对");
        }
        if (item.op === "catchList" && c.kind === "count" && !quotasToCheck.has(clause) && c.values.compare === "恰好" &&
            typeof item.args.list !== "string" && item.args.list.ref === c.values.ref && expr === c.parameters?.yes) {
          suggest(item, "count", c.values.threshold, "足额条件人数", "人");
        }
      });
    }
    if (c.kind !== "repeat" || c.time.mode !== "指定时点" || selected(c, "at")?.args.period !== "每轮") continue;
    const gather = c.parameters?.action?.items.find(item => item.op === "gather");
    const area = gather?.args.area;
    if (!area || typeof area === "string") continue;
    const source = byId.get(area.ref);
    if (!source || source.time.mode === "指定时点" || selected(source, "qualifier")?.op !== "linkedStatus" ||
        selected(source, "qualifier")?.args.group !== "每轮") continue;
    const start = byId.get(source.time.ref);
    const cycle = selected(start, "at");
    const rounds = cycle?.args.rounds;
    if (start?.time.mode !== "指定时点" || cycle?.op !== "rounds" || !positiveInt(rounds)) continue;
    const hits = roundCounts(c.values.counts);
    if (!validCounts(hits) || hits.length === +rounds) continue;
    const issue: Suggestion = { clause, field: "counts",
      message: "关联状态共 " + rounds + " 轮，每轮次数表有 " + hits.length + " 项。" };
    if (+rounds <= 256) {
      const next = hits.slice(0, +rounds);
      while (next.length < +rounds) next.push(hits.at(-1)!);
      issue.sync = { label: (hits.length < +rounds ? "按末轮补到 " : "只保留前 ") + rounds + " 轮",
        write: d => { d.values.counts = next.join("，"); } };
    }
    issues.push(issue);
  }
  return issues;
}
