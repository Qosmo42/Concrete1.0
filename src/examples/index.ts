import { m9s, m10s, m12s } from "./heavy";
import { m11s } from "./m11s";
import { dmu } from "./dmu";
import { annotateParameters } from "./parameters";
import { bind } from "../domain/bindings";
import { indexProject, type Project, type Clause } from "../domain/model";

function annotate(project: Project, outputs: Record<string, Clause["output"]>, bindings: [string, string, string][]) {
  const copy = structuredClone(project);
  const index = indexProject(copy);
  for (const [id, type] of Object.entries(outputs)) index.get(id)!.c.output = type;
  for (const [reader, field, source] of bindings) {
    const target = index.get(reader)!.c;
    const from = index.get(source)!.c;
    if (!target.values[field].includes("「" + from.values.alias + "」")) throw Error(`请检查示例绑定 ${reader}.${field}`);
    bind(target, field, from);
  }
  annotateParameters(copy);
  return copy;
}

const king = annotate(m11s, {
  "forge-pick": "对象", "fire-snapshot": "范围", "ground": "位置", "platform": "对象",
}, [
  ["hits", "action", "tower"], ["share", "yes", "hits"],
  ["fire-replay", "value", "fire-snapshot"], ["meteor-fire", "action", "meteor-pick"],
  ["platform-drop", "action", "platform"], ["meteor-pick", "exclude", "meteor-lock"],
]);

function withCases(p: Project, rules: string[], scenes: [number, ...boolean[]][]) {
  const copy = structuredClone(p);
  const { c, m } = indexProject(copy).get(rules[0])!;
  if (scenes.some(scene => scene.length !== rules.length + 1)) throw Error(`请检查示例判例 ${m.title}`);
  m.cases = scenes.map(([input, ...outcomes]) => ({
    source: c.values.ref, scope: c.values.scope, input,
    expected: rules.map((clause, i) => ({ clause, result: outcomes[i] ? "成立" : "不成立" })),
  }));
  return copy;
}

const cages = annotate(m9s, { "sonic-first": "其他" }, [
  ["vamp-bat", "actor", "vamp-ring"], ["vamp-pop", "region", "vamp-ring"], ["locked", "action", "inmate"],
]);

const water = withCases(annotate(m10s, {}, [
  ["surf-out", "value", "balls"], ["jail-pair", "yes", "jailers"], ["jail-over", "yes", "jailers"],
]), ["jail-count", "jail-pair", "jail-over"], [
  [1, true, false, false], [2, false, true, false], [3, false, false, true],
]);

const cells = annotate(m12s, {}, [
  ["spawn-cell", "value", "tentacle"], ["replay", "value", "copy"], ["wake", "value", "swallow"],
]);

const light = withCases(annotate(dmu, { acc: "数值", chase: "身份" }, [
  ["forced", "action", "chase"], ["light-random", "yes", "light-list"],
  ["wave-damage", "yes", "acc"], ["wave-damage", "no", "acc"],
  ["stars-empty", "no", "stars-list"], ["stars-solo", "yes", "stars-list"],
]), ["light-check", "light-random"],
  [[3, false, true], [2, true, false], [1, false, false]]);

export const examples = [
  { project: cages, topic: "独立对象与接触", start: "inmate" },
  { project: water, topic: "双来源与人数分支", start: "jail-count" },
  { project: withCases(king, ["share"], [[1, true], [0, false]]), topic: "重复判定与逐击分摊", start: "hits" },
  { project: cells, topic: "状态转化与历史记录", start: "replay" },
  { project: withCases(light, ["stars-empty", "stars-solo"], [[0, true, false], [1, false, true], [2, false, false]]),
    topic: "命中、掉档与待核边界", start: "light-check" },
];
