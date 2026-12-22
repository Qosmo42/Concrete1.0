import { newClause } from "./templates";
import { makeAtom, setExpression } from "./parameters";
import { attribution, type Excerpt } from "./materials";
import type { Clause, Kind } from "./model";
import { positive } from "./calculations";

const digit: Record<string, number> = {
  零: 0, 一: 1, 二: 2, 两: 2, 三: 3, 四: 4, 五: 5, 六: 6, 七: 7, 八: 8, 九: 9,
};
const amount = "(?:[0-9]{1,9}(?:\\.[0-9]{1,6})?|[一二两三四五六七八九]?十[一二三四五六七八九]?|[零一二两三四五六七八九])";

function number(s: string) {
  if (/^[0-9]/.test(s)) return s;
  if (!s.includes("十")) return String(digit[s]);
  const [tens, units] = s.split("十");
  return String((digit[tens] ?? 1) * 10 + (digit[units] ?? 0));
}

export function numbersIn(text: string, unit: string): string[] {
  if (!text || !unit || text.length > 4096) return [];
  if (!["人", "次", "秒", "层", "轮", "击", "米", "度", "°", "%", "倍", "名",
    "座", "个", "批", "组", "把", "枚", "道", "片", "种", "只", "颗", "条", "对"].includes(unit)) return [];
  const suffix = ["度", "°"].includes(unit) ? "(?:°|度)" : unit === "%" ? "(?:%|％)" : unit;
  const word = new RegExp("(?<![0-9一二两三四五六七八九十百千万零.负+−-])(" + amount + ")\\s*" + suffix, "gu");
  return [...new Set([...text.matchAll(word)].map(m => number(m[1])))];
}

const tower = new RegExp(`在(场心|场地[东西南北]侧|目标所在位置|场地边缘)(?:生成|出现|出|放置|放)\\s*(${amount})\\s*(个|座)\\s*半径(?:为)?\\s*(${amount})\\s*米的(塔|魔法阵|传送区|漩涡|大漩涡)`, "u");
const ranking = new RegExp(`(随机锁定|随机选出|锁定|选出)(?:距|离)([^，。；、\\s「」]{1,20}?)(最近|最远)的\\s*(${amount})\\s*人`, "u");
const buff = new RegExp(`^([^，。；\\s「」]{1,15}?)(获得|失去|加|被附加)\\s*(${amount})\\s*层\\s*(?:「([^「」]{1,40})」|([^，,；。\\s]{1,15})$)`, "u");
const interval = new RegExp(`(?:每隔|间隔)\\s*(${amount})\\s*秒`, "u");
const rounds = new RegExp(`((?:${amount}\\s*、\\s*)+${amount})\\s*(?:次|击)`, "u");
const damage = new RegExp(`^对([^，。\\s「」]{1,14})各造成\\s*(${amount})\\s*次(火属性|冰属性|风属性|水属性|雷属性|土属性|无属性)?(物理打击|物理斩击|物理突刺|魔法|物理)?伤害$`, "u");
const timing = /^(每轮|每次|每组|每批|每击|首次)?(准备时|咏唱开始时|咏唱结束时|施放时|判定时|命中时|结算时|出现时|消失时|点名时)/u;
const ambiguous = /[约疑或若否未不无？?]|大概|似乎|待核|可能|禁止|改为|除非|没有|避免|无需|取消|请勿/u;
const integer = (s: string) => /^[1-9]\d*$/.test(s);
export type Proposal = { found: string; clause: Clause };

// 只从明示词组生成预览。未出现的时点、候选集合和其他动作留给作者确认，禁止推断引用。
export function propose(quote: Excerpt): Proposal[] {
  if (quote.text.length > 4096) return [];
  const proposals: Proposal[] = [];
  const phrases = quote.text.split(/[。；;！!\r\n]/u).map(s => s.trim()).filter(Boolean);
  const singleInterval = [...quote.text.matchAll(new RegExp(interval, "gu"))].length === 1;
  for (const [line, phrase] of phrases.entries()) {
    if (ambiguous.test(phrase.replaceAll("无属性", ""))) continue;
    let when = timing.exec(phrase);
    const parts = phrase.slice(when?.[0].length ?? 0).split(/[，,]/u).map(s => s.trim()).filter(Boolean);
    for (const part of parts) {
      const matches: (Proposal & { offset: number })[] = [];
      function draft(kind: Kind, title: string) {
        const clause = newClause(kind, title, "proposal");
        clause.original = quote.text;
        clause.evidence = attribution(quote);
        if (when?.[1]) setExpression(clause, "at", { items: [makeAtom("moment", { period: when[1], trigger: when[2] })] });
        else if (when) clause.time.at = when[0];
        return clause;
      }
      const object = tower.exec(part);
      if (object && integer(number(object[2])) && positive(number(object[4]))) {
        const clause = draft("object", "生成" + object[5]);
        clause.values.place = object[1];
        setExpression(clause, "object", { items: [makeAtom("circle", {
          n: number(object[2]), unit: object[3], radius: number(object[4]), object: object[5],
        })] });
        matches.push({ clause, found: object[0], offset: object.index });
      }
      const nearest = ranking.exec(part);
      if (nearest && integer(number(nearest[4]))) {
        const clause = draft("select", "按距离" + nearest[1]);
        clause.values.method = nearest[1];
        clause.values.pool = part.match(/^从([^，。\s]{1,20})中(?:随机)?(?:锁定|选出)/u)?.[1] ?? "";
        setExpression(clause, "target", { items: [makeAtom("distanceOrder", {
          point: nearest[2], order: nearest[3], count: number(nearest[4]),
        })] });
        matches.push({ clause, found: nearest[0], offset: nearest.index });
      }
      const stack = buff.exec(part);
      if (stack && integer(number(stack[3]))) {
        const clause = draft("status", "状态层数");
        clause.values.actor = stack[1];
        clause.values.op = stack[2] === "加" ? "获得" : stack[2];
        clause.values.status = stack[4] ?? stack[5];
        setExpression(clause, "amount", { items: [makeAtom("layers", { layers: number(stack[3]) })] });
        matches.push({ clause, found: stack[0], offset: stack.index });
      }
      const hit = damage.exec(part);
      if (hit && integer(number(hit[2]))) {
        const clause = draft("effect", "逐人伤害");
        setExpression(clause, "action", { items: [makeAtom("damage", {
          target: hit[1], times: number(hit[2]), element: hit[3] ?? "未指定", school: hit[4] ?? "未指定",
        })] });
        matches.push({ clause, found: hit[0], offset: hit.index });
      }
      const time = interval.exec(part);
      if (time && positive(number(time[1]))) {
        const clause = draft("repeat", "重复判定");
        clause.values.interval = number(time[1]);
        const next = phrases[line + 1] ?? "";
        const nearby = !ambiguous.test(next) && /^(?:每轮|各轮|[一二两三四五六七八九十0-9]+轮)(?:分别|各|依次|为|判定|是|[一二两三四五六七八九十0-9])/u.test(next)
          ? phrase + "。" + next : phrase;
        const counts = singleInterval ? nearby.match(rounds) : undefined;
        const hits = counts?.[1].split(/\s*、\s*/u).map(number);
        if (hits?.every(integer) && nearby.split("、").length === hits.length) {
          clause.values.counts = hits.join("，");
        }
        matches.push({ clause, offset: time.index, found: time[0] + (clause.values.counts ? " · " + counts![0] : "") });
      }
      when = null;
      for (const { clause, found } of matches.sort((a, b) => a.offset - b.offset)) {
        proposals.push({ clause, found });
        if (proposals.length === 12) return proposals;
      }
    }
  }
  return proposals;
}
