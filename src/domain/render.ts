import { roundCounts } from "./calculations";
import { selectedTime } from "./parameters";
import { resolved } from "./bindings";
import type { Clause, Index } from "./model";
import { timed } from "./templates";

export function reference(index: Index, current: Clause, id: string) {
  const target = index.get(id);
  if (!target) return "〔缺少引用〕";
  return (target.m === index.get(current.id)?.m ? "" : target.path) + target.number;
}

export function timeText(c: Clause, index: Index) {
  const { mode, ref, seconds } = c.time;
  const detail = selectedTime(c, index);
  const target = reference(index, c, ref) + detail;
  switch (mode) {
    case "指定时点": return detail || "〔时点〕";
    case "结算后": return target + "结算后";
    case "延迟": return `${target}发生 ${seconds || "?"} 秒后`;
    case "同时": return `与${target}同时`;
    case "并行": return `与${target}并行`;
  }
}

function area(v: Clause["values"]) {
  switch (v.shape) {
    case "圆形": return `以${v.origin}为中心发动半径 ${v.radius} 米的圆形攻击`;
    case "环形": return `以${v.origin}为中心发动内半径 ${v.inner} 米、外半径 ${v.outer} 米的环形攻击`;
    case "扇形": return `从${v.origin}朝${v.direction}发动半径 ${v.radius} 米、开角 ${v.angle}° 的扇形攻击`;
    case "直线": return `从${v.origin}朝${v.direction}发动宽 ${v.width} 米、长 ${v.length} 米的直线攻击`;
  }
}

const end = (s: string) => /[。！？]\s*$/u.test(s) ? s : s + "。";
const comma = (s: string) => s ? "，" + s : "";
const spaced = (s: string) => /^\d/.test(s) ? " " + s : s;
const people = (compare: string, n: string) => {
  if (compare === "恰好" && n === "0") return "为空";
  return compare + (["至少", "恰好", "至多"].includes(compare) ? "有 " : " ") + n + " 人";
};
const extra = (s: string) => s ? "。" + s : "";

export function renderClause(c: Clause, index: Index) {
  const v = resolved(c, index);
  const anchor = reference(index, c, v.ref);
  const name = v.alias ? `，记为「${v.alias}」` : "";
  const condition = v.condition ? `若${v.condition}，则` : "";
  const branches = v.yes ? end(v.yes) + (v.no ? "否则，" + v.no : "") : "〔成立时的效果〕";
  const time = timed(c.kind) ? timeText(c, index) : "";
  const lead = time + "，";
  switch (c.kind) {
    case "text": return v.text;
    case "effect": return end(lead + condition + v.action + name);
    case "select": return end(`${lead}从${v.pool}中${v.exclude ? "排除" + v.exclude + "，" : ""}${v.method}${spaced(v.target)}${name}${extra(v.limits)}`);
    case "record": return end(`${lead}记录${v.owner}的${v.value}${name}`);
    case "repeat": {
      const counts = roundCounts(v.counts);
      const rounds = counts.length > 1
        ? `各轮依次判定 ${counts.join("、")} 次`
        : `共判定 ${v.counts || "?"} 次`;
      return end(`${time}首次判定，间隔 ${v.interval || "?"} 秒，${rounds}。每次判定时，${v.action}${name}`);
    }
    case "count": {
      const list = index.get(v.ref)?.c.values.alias;
      return end(`${lead}若${anchor}${v.scope}的「${list || "未命名名单"}」${people(v.compare, v.threshold)}，则${branches}`);
    }
    case "branch": return end(lead + (condition || "若〔条件〕，则") + branches);
    case "object": return end(`${lead}在${v.place}生成${spaced(v.object)}${name}${extra(v.life)}`);
    case "area": return end(lead + area(v) + "，" + v.action);
    case "contact": return end(`${lead}当${v.actor}${v.event}${v.region}时，${v.action}`);
    case "input": return end(`${lead}当${v.actor}${v.event === "移动指令被受理" ? "的" : ""}${v.event}时，${v.cause ? "若" + v.cause + "，则" : ""}${v.action}`);
    case "status": return end(`${lead}${v.actor}${v.op}${spaced(v.amount)}「${v.status}」${comma(v.duration)}${extra(v.behavior)}`);
    case "vision": return end(`${lead}对${v.actor}而言，${v.signal}${v.visibility}${comma(v.limit)}`);
    case "read": return end(`${lead}取${anchor}${v.scope}${v.value}，${v.action}`);
    case "reuse": return end(`${lead}按${anchor}处理 1 次${comma(v.overrides)}`);
    case "see": return end(`与${anchor}${v.scope}为同一次判定`);
  }
}
